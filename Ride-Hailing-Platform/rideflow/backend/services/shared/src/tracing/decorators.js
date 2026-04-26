"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Trace = Trace;
exports.TraceAttribute = TraceAttribute;
const tracer_1 = require("./tracer");
const api_1 = require("@opentelemetry/api");
// Method decorator for automatic tracing
function Trace(operationName) {
    return function (target, propertyKey, descriptor) {
        const originalMethod = descriptor.value;
        const name = operationName || `${target.constructor.name}.${propertyKey}`;
        descriptor.value = async function (...args) {
            const tracer = (0, tracer_1.getTracer)();
            return tracer.startActiveSpan(name, async (span) => {
                try {
                    // Add method arguments as attributes (careful with sensitive data)
                    span.setAttribute('method.name', propertyKey);
                    span.setAttribute('method.class', target.constructor.name);
                    const result = await originalMethod.apply(this, args);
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
        };
        return descriptor;
    };
}
// Add custom attributes to trace
function TraceAttribute(key, valueExtractor) {
    return function (target, propertyKey, descriptor) {
        const originalMethod = descriptor.value;
        descriptor.value = async function (...args) {
            (0, tracer_1.addSpanAttributes)({ [key]: valueExtractor(args) });
            return originalMethod.apply(this, args);
        };
        return descriptor;
    };
}
//# sourceMappingURL=decorators.js.map