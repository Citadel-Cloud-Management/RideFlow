import { getTracer, addSpanAttributes } from './tracer';
import { SpanStatusCode } from '@opentelemetry/api';

// Method decorator for automatic tracing
export function Trace(operationName?: string) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;
    const name = operationName || `${target.constructor.name}.${propertyKey}`;

    descriptor.value = async function (...args: any[]) {
      const tracer = getTracer();
      return tracer.startActiveSpan(name, async (span) => {
        try {
          // Add method arguments as attributes (careful with sensitive data)
          span.setAttribute('method.name', propertyKey);
          span.setAttribute('method.class', target.constructor.name);

          const result = await originalMethod.apply(this, args);
          span.setStatus({ code: SpanStatusCode.OK });
          return result;
        } catch (error) {
          span.setStatus({
            code: SpanStatusCode.ERROR,
            message: error instanceof Error ? error.message : 'Unknown error',
          });
          span.recordException(error as Error);
          throw error;
        } finally {
          span.end();
        }
      });
    };

    return descriptor;
  };
}

// Add custom attributes to trace
export function TraceAttribute(key: string, valueExtractor: (args: any[]) => string | number) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      addSpanAttributes({ [key]: valueExtractor(args) });
      return originalMethod.apply(this, args);
    };

    return descriptor;
  };
}
