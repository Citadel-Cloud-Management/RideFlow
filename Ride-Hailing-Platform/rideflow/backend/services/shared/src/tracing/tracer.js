"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initTracing = initTracing;
exports.getTracer = getTracer;
exports.startSpan = startSpan;
exports.addSpanAttributes = addSpanAttributes;
exports.addSpanEvent = addSpanEvent;
exports.getTraceContext = getTraceContext;
exports.tracingMiddleware = tracingMiddleware;
const sdk_node_1 = require("@opentelemetry/sdk-node");
const auto_instrumentations_node_1 = require("@opentelemetry/auto-instrumentations-node");
const exporter_trace_otlp_http_1 = require("@opentelemetry/exporter-trace-otlp-http");
const resources_1 = require("@opentelemetry/resources");
const semantic_conventions_1 = require("@opentelemetry/semantic-conventions");
const api_1 = require("@opentelemetry/api");
const core_1 = require("@opentelemetry/core");
let sdk = null;
function initTracing(config) {
    if (!config.enabled) {
        console.log('Tracing disabled');
        return;
    }
    const exporter = new exporter_trace_otlp_http_1.OTLPTraceExporter({
        url: config.jaegerEndpoint || 'http://jaeger-collector:4318/v1/traces',
    });
    sdk = new sdk_node_1.NodeSDK({
        resource: new resources_1.Resource({
            [semantic_conventions_1.SemanticResourceAttributes.SERVICE_NAME]: config.serviceName,
            [semantic_conventions_1.SemanticResourceAttributes.SERVICE_VERSION]: config.serviceVersion,
            [semantic_conventions_1.SemanticResourceAttributes.DEPLOYMENT_ENVIRONMENT]: config.environment,
        }),
        traceExporter: exporter,
        instrumentations: [
            (0, auto_instrumentations_node_1.getNodeAutoInstrumentations)({
                '@opentelemetry/instrumentation-http': {
                    ignoreIncomingPaths: ['/health', '/metrics'],
                },
                '@opentelemetry/instrumentation-express': {},
                '@opentelemetry/instrumentation-pg': {},
                '@opentelemetry/instrumentation-redis': {},
                '@opentelemetry/instrumentation-mongodb': {},
                '@opentelemetry/instrumentation-ioredis': {},
            }),
        ],
        textMapPropagator: new core_1.W3CTraceContextPropagator(),
    });
    sdk.start();
    console.log(`Tracing initialized for ${config.serviceName}`);
    // Graceful shutdown
    process.on('SIGTERM', () => {
        sdk?.shutdown()
            .then(() => console.log('Tracing terminated'))
            .catch((err) => console.error('Error terminating tracing', err));
    });
}
// Get the tracer for manual instrumentation
function getTracer(name = 'rideflow') {
    return api_1.trace.getTracer(name);
}
// Create a new span
function startSpan(name, fn) {
    const tracer = getTracer();
    return tracer.startActiveSpan(name, async (span) => {
        try {
            const result = await fn(span);
            span.setStatus({ code: api_1.SpanStatusCode.OK });
            return result;
        }
        catch (error) {
            span.setStatus({
                code: api_1.SpanStatusCode.ERROR,
                message: error instanceof Error ? error.message : 'Unknown error',
            });
            span.recordException(error);
            throw error;
        }
        finally {
            span.end();
        }
    });
}
// Add attributes to current span
function addSpanAttributes(attributes) {
    const span = api_1.trace.getActiveSpan();
    if (span) {
        Object.entries(attributes).forEach(([key, value]) => {
            span.setAttribute(key, value);
        });
    }
}
// Add event to current span
function addSpanEvent(name, attributes) {
    const span = api_1.trace.getActiveSpan();
    if (span) {
        span.addEvent(name, attributes);
    }
}
// Get current trace context for propagation
function getTraceContext() {
    const headers = {};
    // Inject trace context into headers for cross-service calls
    return headers;
}
// Express middleware for tracing
function tracingMiddleware(serviceName) {
    return (req, res, next) => {
        const span = api_1.trace.getActiveSpan();
        if (span) {
            span.setAttribute('http.route', req.route?.path || req.path);
            span.setAttribute('user.id', req.user?.id || 'anonymous');
            span.setAttribute('service.name', serviceName);
        }
        next();
    };
}
//# sourceMappingURL=tracer.js.map