/**
 * Ambient type declarations for sustainability-service
 * These declarations allow TypeScript to compile without node_modules
 */

// Node.js globals
declare const process: {
  env: {
    NODE_ENV?: string;
    PORT?: string;
    REDIS_URL?: string;
    KAFKA_BROKERS?: string;
    ADMIN_API_KEY?: string;
    SERVICE_API_KEY?: string;
    TREE_PLANTING_API_URL?: string;
    TREE_PLANTING_API_KEY?: string;
    TREE_PLANTING_PARTNER_ID?: string;
    [key: string]: string | undefined;
  };
  exit(code?: number): never;
  on(event: string, listener: (...args: any[]) => void): void;
};

// Express module declarations
declare module 'express' {
  export interface Request {
    body: any;
    params: any;
    query: any;
    headers: {
      authorization?: string;
      'x-user-id'?: string;
      'x-user-type'?: string;
      'x-admin-key'?: string;
      'x-service-key'?: string;
      [key: string]: string | string[] | undefined;
    };
    path: string;
    method: string;
    ip?: string;
    get(name: string): string | undefined;
    user?: any;
  }

  export interface Response {
    status(code: number): Response;
    json(body: any): Response;
    getHeader(name: string): string | number | string[] | undefined;
    on(event: string, callback: () => void): void;
    statusCode: number;
  }

  export type NextFunction = (err?: any) => void;

  export interface Router {
    get(path: string, ...handlers: any[]): Router;
    post(path: string, ...handlers: any[]): Router;
    put(path: string, ...handlers: any[]): Router;
    delete(path: string, ...handlers: any[]): Router;
    use(...handlers: any[]): Router;
  }

  export interface Application extends Router {
    listen(port: number | string, callback?: () => void): any;
  }

  function express(): Application;

  namespace express {
    function json(): any;
    function urlencoded(options?: { extended?: boolean }): any;
    function Router(): Router;
  }

  export { Router };
  export default express;
}

// dotenv module
declare module 'dotenv' {
  export function config(options?: any): { parsed?: { [key: string]: string } };
}

// Pino logger
declare module 'pino' {
  interface LogFn {
    (msg: string, ...args: any[]): void;
    (obj: object, msg?: string, ...args: any[]): void;
  }

  interface Logger {
    info: LogFn;
    error: LogFn;
    warn: LogFn;
    debug: LogFn;
    trace: LogFn;
    fatal: LogFn;
  }

  function pino(options?: any): Logger;
  export default pino;
}

// Zod validation
declare module 'zod' {
  export class ZodError extends Error {
    errors: Array<{
      path: (string | number)[];
      message: string;
      code: string;
    }>;
  }

  interface ZodType<T = any> {
    parse(data: unknown): T;
    safeParse(data: unknown): { success: boolean; data?: T; error?: ZodError };
    optional(): ZodType<T | undefined>;
    default(value: T): ZodType<T>;
  }

  interface ZodString extends ZodType<string> {
    min(length: number): ZodString;
    max(length: number): ZodString;
    uuid(): ZodString;
    datetime(): ZodString;
  }

  interface ZodNumber extends ZodType<number> {
    min(value: number): ZodNumber;
    max(value: number): ZodNumber;
    int(): ZodNumber;
    positive(): ZodNumber;
  }

  interface ZodBoolean extends ZodType<boolean> {}

  interface ZodArray<T> extends ZodType<T[]> {
    min(length: number): ZodArray<T>;
    max(length: number): ZodArray<T>;
  }

  interface ZodObject<T extends Record<string, any>> extends ZodType<T> {}

  interface ZodEnum<T extends [string, ...string[]]> extends ZodType<T[number]> {}

  interface ZodCoerce {
    number(): ZodNumber;
    boolean(): ZodType<boolean>;
    string(): ZodString;
  }

  export const z: {
    string(): ZodString;
    number(): ZodNumber;
    boolean(): ZodBoolean;
    array<T>(schema: ZodType<T>): ZodArray<T>;
    object<T extends Record<string, ZodType>>(shape: T): ZodObject<{ [K in keyof T]: T[K] extends ZodType<infer V> ? V : never }>;
    enum<T extends [string, ...string[]]>(values: T): ZodEnum<T>;
    coerce: ZodCoerce;
  };

  export type ZodSchema<T = any> = ZodType<T>;
  export type infer<T extends ZodType> = T extends ZodType<infer V> ? V : never;
}

// Prisma Client
declare module '@prisma/client' {
  export enum UserType {
    RIDER = 'RIDER',
    DRIVER = 'DRIVER',
    ADMIN = 'ADMIN',
  }

  export enum PeriodType {
    DAILY = 'DAILY',
    WEEKLY = 'WEEKLY',
    MONTHLY = 'MONTHLY',
    YEARLY = 'YEARLY',
  }

  export enum GreenLevel {
    SEEDLING = 'SEEDLING',
    SPROUT = 'SPROUT',
    SAPLING = 'SAPLING',
    TREE = 'TREE',
    FOREST = 'FOREST',
  }

  export enum GreenTransactionType {
    EARNED_EV_RIDE = 'EARNED_EV_RIDE',
    EARNED_POOL_RIDE = 'EARNED_POOL_RIDE',
    EARNED_CHARGING = 'EARNED_CHARGING',
    EARNED_REFERRAL = 'EARNED_REFERRAL',
    EARNED_BONUS = 'EARNED_BONUS',
    REDEEMED = 'REDEEMED',
    EXPIRED = 'EXPIRED',
    ADJUSTED = 'ADJUSTED',
  }

  export enum StationStatus {
    OPERATIONAL = 'OPERATIONAL',
    PARTIAL = 'PARTIAL',
    OFFLINE = 'OFFLINE',
    MAINTENANCE = 'MAINTENANCE',
  }

  export enum SessionStatus {
    IN_PROGRESS = 'IN_PROGRESS',
    COMPLETED = 'COMPLETED',
    CANCELLED = 'CANCELLED',
    FAILED = 'FAILED',
  }

  export namespace Prisma {
    export class PrismaClientKnownRequestError extends Error {
      code: string;
      meta?: Record<string, any>;
    }
  }

  export class PrismaClient {
    carbonFootprint: any;
    greenCredits: any;
    greenTransaction: any;
    greenReward: any;
    redeemedReward: any;
    eVVehicle: any;
    chargingStation: any;
    chargingSession: any;
    stationReview: any;
    treePlanting: any;
    greenCampaign: any;

    $connect(): Promise<void>;
    $disconnect(): Promise<void>;
  }
}

// UUID
declare module 'uuid' {
  export function v4(): string;
}

// IORedis
declare module 'ioredis' {
  class Redis {
    constructor(url?: string);
    on(event: string, callback: (error: Error) => void): void;
    call(...args: any[]): Promise<any>;
    get(key: string): Promise<string | null>;
    set(key: string, value: string, ...args: any[]): Promise<'OK'>;
    del(key: string): Promise<number>;
    quit(): Promise<'OK'>;
  }
  export default Redis;
}

// Geolib
declare module 'geolib' {
  export function getDistance(
    from: { latitude: number; longitude: number },
    to: { latitude: number; longitude: number }
  ): number;
}

// Axios
declare module 'axios' {
  interface AxiosResponse<T = any> {
    data: T;
    status: number;
    statusText: string;
    headers: Record<string, string>;
  }

  interface AxiosRequestConfig {
    url?: string;
    method?: string;
    baseURL?: string;
    headers?: Record<string, string>;
    params?: any;
    data?: any;
    timeout?: number;
  }

  interface AxiosInstance {
    get<T = any>(url: string, config?: AxiosRequestConfig): Promise<AxiosResponse<T>>;
    post<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<AxiosResponse<T>>;
    put<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<AxiosResponse<T>>;
    delete<T = any>(url: string, config?: AxiosRequestConfig): Promise<AxiosResponse<T>>;
  }

  const axios: AxiosInstance & {
    create(config?: AxiosRequestConfig): AxiosInstance;
  };

  export default axios;
}

// Express Rate Limit
declare module 'express-rate-limit' {
  import { Request, Response, NextFunction } from 'express';

  export interface RateLimitRequestHandler {
    (req: Request, res: Response, next: NextFunction): void;
  }

  interface Options {
    windowMs?: number;
    max?: number;
    standardHeaders?: boolean;
    legacyHeaders?: boolean;
    store?: any;
    keyGenerator?: (req: Request) => string;
    handler?: (req: Request, res: Response) => void;
    skip?: (req: Request) => boolean;
  }

  function rateLimit(options?: Options): RateLimitRequestHandler;
  export default rateLimit;
}

// Rate Limit Redis
declare module 'rate-limit-redis' {
  export class RedisStore {
    constructor(options: {
      sendCommand: (...args: string[]) => Promise<any>;
      prefix?: string;
    });
  }
}

// KafkaJS
declare module 'kafkajs' {
  export interface Message {
    key?: string;
    value: string | Buffer;
    headers?: Record<string, string>;
  }

  export interface ProducerRecord {
    topic: string;
    messages: Message[];
  }

  export interface Producer {
    connect(): Promise<void>;
    disconnect(): Promise<void>;
    send(record: ProducerRecord): Promise<any>;
  }

  export interface KafkaConfig {
    clientId: string;
    brokers: string[];
    retry?: {
      initialRetryTime?: number;
      retries?: number;
    };
  }

  export interface ProducerConfig {
    allowAutoTopicCreation?: boolean;
    transactionTimeout?: number;
  }

  export class Kafka {
    constructor(config: KafkaConfig);
    producer(config?: ProducerConfig): Producer;
  }
}

// Extend Error constructor for captureStackTrace
interface ErrorConstructor {
  captureStackTrace(targetObject: object, constructorOpt?: Function): void;
}
