import { Span } from '@opentelemetry/api';
interface TracingConfig {
    serviceName: string;
    serviceVersion: string;
    environment: string;
    jaegerEndpoint?: string;
    enabled?: boolean;
}
export declare function initTracing(config: TracingConfig): void;
export declare function getTracer(name?: string): any;
export declare function startSpan(name: string, fn: (span: Span) => Promise<any>): Promise<any>;
export declare function addSpanAttributes(attributes: Record<string, string | number | boolean>): void;
export declare function addSpanEvent(name: string, attributes?: Record<string, string | number>): void;
export declare function getTraceContext(): Record<string, string>;
export declare function tracingMiddleware(serviceName: string): (req: any, res: any, next: any) => void;
export {};
//# sourceMappingURL=tracer.d.ts.map