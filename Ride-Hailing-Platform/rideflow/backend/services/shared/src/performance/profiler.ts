/**
 * Request Profiler
 * Detailed performance profiling for requests and operations
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../observability/logger';
import { performance, PerformanceObserver } from 'perf_hooks';

interface ProfileEntry {
  id: string;
  name: string;
  startTime: number;
  duration?: number;
  metadata?: Record<string, any>;
  children: ProfileEntry[];
}

interface RequestProfile {
  requestId: string;
  method: string;
  path: string;
  startTime: number;
  endTime?: number;
  duration?: number;
  entries: ProfileEntry[];
  metadata: {
    statusCode?: number;
    responseSize?: number;
    queryCount?: number;
    cacheHits?: number;
    cacheMisses?: number;
  };
}

export class Profiler {
  private profiles: Map<string, RequestProfile> = new Map();
  private currentContext: Map<string, ProfileEntry[]> = new Map();
  private readonly MAX_PROFILES = 100;

  constructor() {
    this.setupPerformanceObserver();
  }

  /**
   * Setup performance observer
   */
  private setupPerformanceObserver(): void {
    const obs = new PerformanceObserver((items) => {
      items.getEntries().forEach((entry) => {
        logger.debug('Performance entry', {
          name: entry.name,
          duration: entry.duration,
          entryType: entry.entryType,
        });
      });
    });

    obs.observe({ entryTypes: ['measure', 'function'] });
  }

  /**
   * Start profiling a request
   */
  startRequest(req: Request): string {
    const requestId = this.generateRequestId();

    const profile: RequestProfile = {
      requestId,
      method: req.method,
      path: req.path,
      startTime: Date.now(),
      entries: [],
      metadata: {},
    };

    this.profiles.set(requestId, profile);
    this.currentContext.set(requestId, []);

    // Store requestId in request object
    (req as any).profileId = requestId;

    return requestId;
  }

  /**
   * End profiling a request
   */
  endRequest(requestId: string, res: Response): void {
    const profile = this.profiles.get(requestId);
    if (!profile) return;

    profile.endTime = Date.now();
    profile.duration = profile.endTime - profile.startTime;
    profile.metadata.statusCode = res.statusCode;

    // Log profile if it's slow
    if (profile.duration > 1000) {
      logger.warn('Slow request detected', this.getProfileSummary(requestId));
    } else {
      logger.debug('Request profile', this.getProfileSummary(requestId));
    }

    // Cleanup context
    this.currentContext.delete(requestId);

    // Maintain profile history size
    if (this.profiles.size > this.MAX_PROFILES) {
      const oldestKey = this.profiles.keys().next().value;
      this.profiles.delete(oldestKey);
    }
  }

  /**
   * Start a profile entry
   */
  start(requestId: string, name: string, metadata?: Record<string, any>): string {
    const entry: ProfileEntry = {
      id: this.generateEntryId(),
      name,
      startTime: performance.now(),
      metadata,
      children: [],
    };

    const context = this.currentContext.get(requestId);
    if (context) {
      context.push(entry);
    }

    const profile = this.profiles.get(requestId);
    if (profile) {
      profile.entries.push(entry);
    }

    performance.mark(`${name}-start`);

    return entry.id;
  }

  /**
   * End a profile entry
   */
  end(requestId: string, entryId: string): void {
    const profile = this.profiles.get(requestId);
    if (!profile) return;

    const entry = this.findEntry(profile.entries, entryId);
    if (!entry) return;

    entry.duration = performance.now() - entry.startTime;

    performance.mark(`${entry.name}-end`);
    performance.measure(
      entry.name,
      `${entry.name}-start`,
      `${entry.name}-end`
    );
  }

  /**
   * Find entry by ID
   */
  private findEntry(entries: ProfileEntry[], id: string): ProfileEntry | null {
    for (const entry of entries) {
      if (entry.id === id) return entry;

      const child = this.findEntry(entry.children, id);
      if (child) return child;
    }

    return null;
  }

  /**
   * Add metadata to request profile
   */
  addMetadata(requestId: string, key: string, value: any): void {
    const profile = this.profiles.get(requestId);
    if (profile) {
      profile.metadata[key] = value;
    }
  }

  /**
   * Get profile summary
   */
  getProfileSummary(requestId: string): any {
    const profile = this.profiles.get(requestId);
    if (!profile) return null;

    return {
      requestId: profile.requestId,
      method: profile.method,
      path: profile.path,
      duration: profile.duration,
      statusCode: profile.metadata.statusCode,
      operations: profile.entries.length,
      slowestOperations: this.getSlowestOperations(profile.entries, 5),
      metadata: profile.metadata,
    };
  }

  /**
   * Get slowest operations
   */
  private getSlowestOperations(
    entries: ProfileEntry[],
    limit: number
  ): Array<{ name: string; duration: number }> {
    return entries
      .filter(e => e.duration !== undefined)
      .sort((a, b) => (b.duration || 0) - (a.duration || 0))
      .slice(0, limit)
      .map(e => ({ name: e.name, duration: e.duration! }));
  }

  /**
   * Get all profiles
   */
  getAllProfiles(): RequestProfile[] {
    return Array.from(this.profiles.values());
  }

  /**
   * Get slow requests
   */
  getSlowRequests(threshold = 1000): RequestProfile[] {
    return Array.from(this.profiles.values())
      .filter(p => (p.duration || 0) > threshold)
      .sort((a, b) => (b.duration || 0) - (a.duration || 0));
  }

  /**
   * Generate request ID
   */
  private generateRequestId(): string {
    return `req_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  }

  /**
   * Generate entry ID
   */
  private generateEntryId(): string {
    return `entry_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  }

  /**
   * Clear profiles
   */
  clearProfiles(): void {
    this.profiles.clear();
    this.currentContext.clear();
  }
}

// Singleton instance
export const profiler = new Profiler();

/**
 * Express middleware for request profiling
 */
export function profilerMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const requestId = profiler.startRequest(req);

    // Track response size
    const originalSend = res.send;
    res.send = function (body: any): Response {
      const size = Buffer.byteLength(JSON.stringify(body));
      profiler.addMetadata(requestId, 'responseSize', size);
      return originalSend.call(this, body);
    };

    // End profiling when response finishes
    res.on('finish', () => {
      profiler.endRequest(requestId, res);
    });

    next();
  };
}

/**
 * Async operation profiler decorator
 */
export function profileAsync(name: string) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const requestId = (this as any).requestId || 'default';
      const entryId = profiler.start(requestId, `${name}.${propertyKey}`);

      try {
        const result = await originalMethod.apply(this, args);
        profiler.end(requestId, entryId);
        return result;
      } catch (error) {
        profiler.end(requestId, entryId);
        throw error;
      }
    };

    return descriptor;
  };
}

/**
 * Function profiler wrapper
 */
export async function profileFunction<T>(
  name: string,
  fn: () => Promise<T>,
  requestId = 'default'
): Promise<T> {
  const entryId = profiler.start(requestId, name);

  try {
    const result = await fn();
    profiler.end(requestId, entryId);
    return result;
  } catch (error) {
    profiler.end(requestId, entryId);
    throw error;
  }
}

/**
 * Database query profiler
 */
export function createQueryProfiler(requestId: string) {
  return {
    start: (query: string) => {
      return profiler.start(requestId, `db:${query.substring(0, 50)}...`);
    },
    end: (entryId: string) => {
      profiler.end(requestId, entryId);
    },
  };
}

export default profilerMiddleware;
