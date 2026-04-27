import { Client as OpenSearchClient } from '@opensearch-project/opensearch';
import pino from 'pino';
import { v4 as uuid } from 'uuid';

const logger = pino({ name: 'knowledge-graph' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type NodeType = 'service' | 'agent' | 'tool' | 'concept' | 'entity' | 'event' | 'source';

export type RelationshipType =
  | 'depends_on'
  | 'produces'
  | 'consumes'
  | 'contains'
  | 'references'
  | 'contradicts'
  | 'extends'
  | 'implements';

export interface GraphNode {
  readonly id: string;
  readonly tenantId: string;
  readonly type: NodeType;
  readonly label: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface GraphEdge {
  readonly id: string;
  readonly tenantId: string;
  readonly from: string;
  readonly to: string;
  readonly relationship: RelationshipType;
  readonly weight: number;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export interface TraversalResult {
  readonly nodes: ReadonlyArray<GraphNode>;
  readonly edges: ReadonlyArray<GraphEdge>;
  readonly depth: number;
}

export interface QueryPattern {
  readonly startNodeId?: string;
  readonly nodeType?: NodeType;
  readonly relationship?: RelationshipType;
  readonly maxDepth?: number;
  readonly tenantId: string;
}

export interface ExtractedEntity {
  readonly label: string;
  readonly type: NodeType;
  readonly mentions: ReadonlyArray<string>;
}

export interface ExtractionResult {
  readonly entities: ReadonlyArray<ExtractedEntity>;
  readonly relationships: ReadonlyArray<{
    readonly from: string;
    readonly to: string;
    readonly relationship: RelationshipType;
  }>;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const NODES_INDEX = 'rideflow-graph-nodes';
const EDGES_INDEX = 'rideflow-graph-edges';
const DEFAULT_MAX_DEPTH = 3;

// Known RideFlow entities for extraction
const KNOWN_SERVICES: ReadonlyArray<string> = [
  'api-gateway', 'auth-service', 'user-service', 'driver-service',
  'ride-service', 'payment-service', 'notification-service', 'matching-service',
  'pricing-service', 'analytics-service', 'subscription-service', 'loyalty-service',
  'pooling-service', 'negotiation-service', 'driver-finance-service', 'fraud-service',
  'admin-service', 'ai-service', 'marketing-service',
];

const KNOWN_CONCEPTS: ReadonlyArray<string> = [
  'surge pricing', 'ride pooling', 'driver matching', 'fare calculation',
  'event sourcing', 'circuit breaker', 'rate limiting', 'jwt authentication',
  'kafka events', 'redis caching', 'opensearch', 'prisma orm',
];

// ---------------------------------------------------------------------------
// KnowledgeGraph
// ---------------------------------------------------------------------------

export class KnowledgeGraph {
  private readonly client: OpenSearchClient;

  constructor(nodeUrl: string) {
    this.client = new OpenSearchClient({ node: nodeUrl });
  }

  async ensureIndices(): Promise<void> {
    await this.createIndexIfMissing(NODES_INDEX, {
      id: { type: 'keyword' },
      tenantId: { type: 'keyword' },
      type: { type: 'keyword' },
      label: { type: 'text', fields: { keyword: { type: 'keyword' } } },
      data: { type: 'object', enabled: true },
      createdAt: { type: 'date' },
      updatedAt: { type: 'date' },
    });
    await this.createIndexIfMissing(EDGES_INDEX, {
      id: { type: 'keyword' },
      tenantId: { type: 'keyword' },
      from: { type: 'keyword' },
      to: { type: 'keyword' },
      relationship: { type: 'keyword' },
      weight: { type: 'float' },
      metadata: { type: 'object', enabled: true },
    });
    logger.info('Graph indices ensured');
  }

  async addNode(
    tenantId: string,
    type: NodeType,
    label: string,
    data: Record<string, unknown> = {},
  ): Promise<GraphNode> {
    const node: GraphNode = {
      id: uuid(),
      tenantId,
      type,
      label,
      data,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await this.client.index({
      index: NODES_INDEX,
      id: node.id,
      body: node,
      refresh: 'wait_for',
    });
    logger.info({ nodeId: node.id, type, label }, 'Node added');
    return node;
  }

  async addEdge(
    tenantId: string,
    from: string,
    to: string,
    relationship: RelationshipType,
    weight: number = 1.0,
    metadata: Record<string, unknown> = {},
  ): Promise<GraphEdge> {
    const edge: GraphEdge = {
      id: uuid(),
      tenantId,
      from,
      to,
      relationship,
      weight,
      metadata,
    };
    await this.client.index({
      index: EDGES_INDEX,
      id: edge.id,
      body: edge,
      refresh: 'wait_for',
    });
    logger.info({ edgeId: edge.id, from, to, relationship }, 'Edge added');
    return edge;
  }

  async findNodeByLabel(tenantId: string, label: string): Promise<GraphNode | null> {
    const response = await this.client.search({
      index: NODES_INDEX,
      body: {
        size: 1,
        query: {
          bool: {
            must: [
              { term: { tenantId } },
              { term: { 'label.keyword': label } },
            ],
          },
        },
      },
    });
    const hit = response.body.hits.hits[0] as { _source: GraphNode } | undefined;
    return hit?._source ?? null;
  }

  async query(pattern: QueryPattern): Promise<TraversalResult> {
    const maxDepth = pattern.maxDepth ?? DEFAULT_MAX_DEPTH;
    const collectedNodes = new Map<string, GraphNode>();
    const collectedEdges: GraphEdge[] = [];

    if (pattern.startNodeId) {
      await this.traverseFrom(
        pattern.tenantId,
        pattern.startNodeId,
        maxDepth,
        collectedNodes,
        collectedEdges,
        pattern.relationship,
      );
    } else if (pattern.nodeType) {
      const nodes = await this.findNodesByType(pattern.tenantId, pattern.nodeType);
      for (const node of nodes) {
        collectedNodes.set(node.id, node);
      }
    }

    return {
      nodes: Array.from(collectedNodes.values()),
      edges: collectedEdges,
      depth: maxDepth,
    };
  }

  /** Extract entities and relationships from raw text. */
  extractFromText(text: string): ExtractionResult {
    const lowerText = text.toLowerCase();
    const entities: ExtractedEntity[] = [];
    const relationships: ExtractionResult['relationships'][number][] = [];

    // Detect known services
    for (const service of KNOWN_SERVICES) {
      const escapedService = service.replace(/-/g, '[\\s-]');
      const pattern = new RegExp(escapedService, 'gi');
      const matches = text.match(pattern);
      if (matches) {
        entities.push({
          label: service,
          type: 'service',
          mentions: [...matches],
        });
      }
    }

    // Detect known concepts
    for (const concept of KNOWN_CONCEPTS) {
      if (lowerText.includes(concept)) {
        entities.push({
          label: concept,
          type: 'concept',
          mentions: [concept],
        });
      }
    }

    // Infer relationships from co-occurrence in proximity
    const serviceLabels = entities
      .filter((e) => e.type === 'service')
      .map((e) => e.label);

    // If multiple services appear in the same document, infer references
    for (let i = 0; i < serviceLabels.length; i++) {
      for (let j = i + 1; j < serviceLabels.length; j++) {
        const from = serviceLabels[i];
        const to = serviceLabels[j];
        if (from && to) {
          relationships.push({ from, to, relationship: 'references' });
        }
      }
    }

    return { entities, relationships };
  }

  /** Ingest a document: extract entities/relationships and store in the graph. */
  async ingest(
    tenantId: string,
    documentId: string,
    content: string,
  ): Promise<{ nodeCount: number; edgeCount: number }> {
    const extraction = this.extractFromText(content);

    const nodeMap = new Map<string, string>(); // label -> node ID
    let nodeCount = 0;
    let edgeCount = 0;

    // Upsert extracted entity nodes
    for (const entity of extraction.entities) {
      const existing = await this.findNodeByLabel(tenantId, entity.label);
      if (existing) {
        nodeMap.set(entity.label, existing.id);
      } else {
        const node = await this.addNode(tenantId, entity.type, entity.label, {
          sourceDocument: documentId,
          mentionCount: entity.mentions.length,
        });
        nodeMap.set(entity.label, node.id);
        nodeCount++;
      }
    }

    // Create relationship edges
    for (const rel of extraction.relationships) {
      const fromId = nodeMap.get(rel.from);
      const toId = nodeMap.get(rel.to);
      if (fromId && toId) {
        await this.addEdge(tenantId, fromId, toId, rel.relationship);
        edgeCount++;
      }
    }

    logger.info({ documentId, nodeCount, edgeCount }, 'Document ingested into graph');
    return { nodeCount, edgeCount };
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private async traverseFrom(
    tenantId: string,
    nodeId: string,
    depth: number,
    nodes: Map<string, GraphNode>,
    edges: GraphEdge[],
    filterRelationship?: RelationshipType,
  ): Promise<void> {
    if (depth <= 0 || nodes.has(nodeId)) return;

    const nodeRes = await this.client.search({
      index: NODES_INDEX,
      body: {
        size: 1,
        query: {
          bool: {
            must: [{ term: { tenantId } }, { term: { id: nodeId } }],
          },
        },
      },
    });
    const nodeHit = nodeRes.body.hits.hits[0] as { _source: GraphNode } | undefined;
    if (!nodeHit) return;

    nodes.set(nodeId, nodeHit._source);

    const edgeMust: unknown[] = [
      { term: { tenantId } },
      {
        bool: {
          should: [{ term: { from: nodeId } }, { term: { to: nodeId } }],
        },
      },
    ];
    if (filterRelationship) {
      edgeMust.push({ term: { relationship: filterRelationship } });
    }

    const edgeRes = await this.client.search({
      index: EDGES_INDEX,
      body: {
        size: 100,
        query: { bool: { must: edgeMust } },
      },
    });

    const hits = edgeRes.body.hits.hits as ReadonlyArray<{ _source: GraphEdge }>;
    for (const hit of hits) {
      const edge = hit._source;
      edges.push(edge);
      const neighborId = edge.from === nodeId ? edge.to : edge.from;
      await this.traverseFrom(
        tenantId,
        neighborId,
        depth - 1,
        nodes,
        edges,
        filterRelationship,
      );
    }
  }

  private async findNodesByType(
    tenantId: string,
    type: NodeType,
  ): Promise<ReadonlyArray<GraphNode>> {
    const res = await this.client.search({
      index: NODES_INDEX,
      body: {
        size: 200,
        query: {
          bool: {
            must: [{ term: { tenantId } }, { term: { type } }],
          },
        },
      },
    });
    return (res.body.hits.hits as ReadonlyArray<{ _source: GraphNode }>).map(
      (h) => h._source,
    );
  }

  private async createIndexIfMissing(
    index: string,
    properties: Record<string, unknown>,
  ): Promise<void> {
    const exists = await this.client.indices.exists({ index });
    if (exists.body) return;
    await this.client.indices.create({
      index,
      body: { mappings: { properties } },
    });
    logger.info({ index }, 'Index created');
  }
}
