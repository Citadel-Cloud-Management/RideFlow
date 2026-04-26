// Type declarations for external modules when node_modules is not available

declare module 'express' {
  import { IncomingMessage, ServerResponse } from 'http';

  export interface Request extends IncomingMessage {
    body: any;
    params: { [key: string]: string };
    query: { [key: string]: string | string[] | undefined };
    headers: { [key: string]: string | string[] | undefined };
    method: string;
    path: string;
    url: string;
    user?: any;
    riderId?: string;
    driverId?: string;
  }

  export interface Response extends ServerResponse {
    status(code: number): Response;
    json(body: any): Response;
    send(body?: any): Response;
    sendStatus(code: number): Response;
    header(name: string, value: string): Response;
    set(name: string, value: string): Response;
  }

  export type NextFunction = (err?: any) => void;

  export interface RequestHandler {
    (req: Request, res: Response, next: NextFunction): void | Promise<void>;
  }

  export interface ErrorRequestHandler {
    (err: Error, req: Request, res: Response, next: NextFunction): void | Promise<void>;
  }

  export interface Router {
    get(path: string, ...handlers: RequestHandler[]): Router;
    post(path: string, ...handlers: RequestHandler[]): Router;
    put(path: string, ...handlers: RequestHandler[]): Router;
    patch(path: string, ...handlers: RequestHandler[]): Router;
    delete(path: string, ...handlers: RequestHandler[]): Router;
    use(...handlers: (RequestHandler | ErrorRequestHandler)[]): Router;
    use(path: string, ...handlers: (RequestHandler | ErrorRequestHandler | Router)[]): Router;
  }

  export interface Express extends Router {
    listen(port: number, callback?: () => void): any;
  }

  export function Router(): Router;

  function express(): Express;
  namespace express {
    export function json(): RequestHandler;
    export function urlencoded(options: { extended: boolean }): RequestHandler;
  }

  export default express;
}

declare module 'zod' {
  export interface ZodError extends Error {
    errors: Array<{
      path: (string | number)[];
      message: string;
      code: string;
    }>;
  }

  export const ZodError: {
    new (errors: any[]): ZodError;
    prototype: ZodError;
  };

  export interface ZodType<T = any> {
    parse(data: unknown): T;
    safeParse(data: unknown): { success: boolean; data?: T; error?: ZodError };
    optional(): ZodType<T | undefined>;
  }

  export interface ZodSchema<T = any> extends ZodType<T> {}

  export interface ZodString extends ZodType<string> {
    min(length: number, message?: string): ZodString;
    max(length: number, message?: string): ZodString;
    datetime(options?: object): ZodString;
    uuid(message?: string): ZodString;
    optional(): ZodType<string | undefined>;
  }

  export interface ZodNumber extends ZodType<number> {
    min(value: number): ZodNumber;
    max(value: number): ZodNumber;
    int(): ZodNumber;
    positive(): ZodNumber;
    optional(): ZodType<number | undefined>;
  }

  export interface ZodBoolean extends ZodType<boolean> {
    optional(): ZodType<boolean | undefined>;
  }

  export interface ZodObject<T extends object = object> extends ZodType<T> {
    optional(): ZodType<T | undefined>;
    shape: { [K in keyof T]: ZodType<T[K]> };
  }

  export interface ZodArray<T> extends ZodType<T[]> {
    optional(): ZodType<T[] | undefined>;
  }

  export interface ZodEnum<T extends string> extends ZodType<T> {
    optional(): ZodType<T | undefined>;
  }

  export const z: {
    string(): ZodString;
    number(): ZodNumber;
    boolean(): ZodBoolean;
    object<T extends { [key: string]: ZodType }>(shape: T): ZodObject<{ [K in keyof T]: T[K] extends ZodType<infer U> ? U : never }>;
    array<T>(schema: ZodType<T>): ZodArray<T>;
    enum<T extends readonly [string, ...string[]]>(values: T): ZodEnum<T[number]>;
    ZodError: typeof ZodError;
  };

  export { z };
}

declare module 'jsonwebtoken' {
  export interface JwtPayload {
    [key: string]: any;
  }

  export interface VerifyCallback {
    (err: Error | null, decoded: JwtPayload | undefined): void;
  }

  export interface SignOptions {
    expiresIn?: string | number;
    algorithm?: string;
  }

  export function sign(payload: object, secret: string, options?: SignOptions): string;
  export function verify(token: string, secret: string, callback: VerifyCallback): void;
  export function verify(token: string, secret: string): JwtPayload;
  export function decode(token: string): JwtPayload | null;

  const jwt: {
    sign: typeof sign;
    verify: typeof verify;
    decode: typeof decode;
  };

  export default jwt;
}

declare module 'pino' {
  export interface LoggerOptions {
    level?: string;
    transport?: {
      target: string;
      options?: {
        colorize?: boolean;
      };
    };
  }

  export interface Logger {
    info(msg: string, ...args: any[]): void;
    error(msg: string, ...args: any[]): void;
    warn(msg: string, ...args: any[]): void;
    debug(msg: string, ...args: any[]): void;
    trace(msg: string, ...args: any[]): void;
    fatal(msg: string, ...args: any[]): void;
  }

  function pino(options?: LoggerOptions): Logger;

  export default pino;
}

declare module '@prisma/client' {
  export enum PoolRideStatus {
    SEARCHING = 'SEARCHING',
    MATCHING = 'MATCHING',
    CONFIRMED = 'CONFIRMED',
    DRIVER_ASSIGNED = 'DRIVER_ASSIGNED',
    IN_PROGRESS = 'IN_PROGRESS',
    COMPLETED = 'COMPLETED',
    CANCELLED = 'CANCELLED'
  }

  export enum PassengerStatus {
    PENDING = 'PENDING',
    MATCHED = 'MATCHED',
    CONFIRMED = 'CONFIRMED',
    PICKED_UP = 'PICKED_UP',
    DROPPED_OFF = 'DROPPED_OFF',
    CANCELLED = 'CANCELLED'
  }

  export enum RequestStatus {
    PENDING = 'PENDING',
    MATCHED = 'MATCHED',
    EXPIRED = 'EXPIRED',
    CANCELLED = 'CANCELLED'
  }

  export interface PoolRequest {
    id: string;
    riderId: string;
    pickupLat: number;
    pickupLng: number;
    pickupAddress: string;
    dropoffLat: number;
    dropoffLng: number;
    dropoffAddress: string;
    maxWaitTime: number;
    walkingTolerance: number;
    quietRide: boolean;
    maxDetourPercentage: number;
    requestedPickupTime?: Date | null;
    maxAcceptableFare?: number | null;
    estimatedFare: number;
    expiresAt: Date;
    status: RequestStatus;
    matchedPoolRideId?: string | null;
    matchedAt?: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }

  export interface PoolRide {
    id: string;
    status: PoolRideStatus;
    vehicleType: string;
    maxPassengers: number;
    currentPassengers: number;
    totalDistance?: number | null;
    totalDuration?: number | null;
    baseFare: number;
    perSeatFare: number;
    savingsPercentage: number;
    driverId?: string | null;
    driverAcceptedAt?: Date | null;
    startedAt?: Date | null;
    completedAt?: Date | null;
    passengers?: PoolPassenger[];
    stops?: PoolStop[];
    waypoints?: any[];
    estimatedDuration?: number;
    createdAt: Date;
    updatedAt: Date;
  }

  export interface PoolPassenger {
    id: string;
    poolRideId: string;
    riderId: string;
    status: PassengerStatus;
    pickupLat: number;
    pickupLng: number;
    pickupAddress: string;
    dropoffLat: number;
    dropoffLng: number;
    dropoffAddress: string;
    walkingTolerance: number;
    quietRide: boolean;
    individualFare: number;
    originalSoloFare: number;
    savingsAmount: number;
    actualPickup?: Date | null;
    actualDropoff?: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }

  export interface PoolStop {
    id: string;
    poolRideId: string;
    passengerId: string;
    stopType: string;
    latitude: number;
    longitude: number;
    address: string;
    sequenceOrder: number;
    arrivedAt?: Date | null;
    createdAt: Date;
  }

  export interface PoolCompatibility {
    id: string;
    request1Id: string;
    request2Id: string;
    compatibilityScore: number;
    sharedDistance: number;
    totalDetour: number;
    timeSavings: number;
    routeOverlap: number;
    pickupProximity: number;
    dropoffProximity: number;
    timeCompatibility: number;
    preferenceMatch: number;
    createdAt: Date;
  }

  export class PrismaClient {
    poolRequest: {
      create(args: { data: Partial<PoolRequest> }): Promise<PoolRequest>;
      findUnique(args: { where: { id: string } }): Promise<PoolRequest | null>;
      update(args: { where: { id: string }; data: Partial<PoolRequest> }): Promise<PoolRequest>;
      findMany(args?: any): Promise<PoolRequest[]>;
    };
    poolRide: {
      create(args: { data: Partial<PoolRide> }): Promise<PoolRide>;
      findUnique(args: { where: { id: string }; include?: any }): Promise<PoolRide | null>;
      update(args: { where: { id: string }; data: any; include?: any }): Promise<PoolRide>;
      findMany(args?: any): Promise<PoolRide[]>;
    };
    poolPassenger: {
      create(args: { data: Partial<PoolPassenger> }): Promise<PoolPassenger>;
      findUnique(args: { where: { id: string } }): Promise<PoolPassenger | null>;
      update(args: { where: { id: string }; data: Partial<PoolPassenger> }): Promise<PoolPassenger>;
      updateMany(args: { where: any; data: any }): Promise<{ count: number }>;
    };
    poolStop: {
      create(args: { data: Partial<PoolStop> }): Promise<PoolStop>;
      createMany(args: { data: Partial<PoolStop>[] }): Promise<{ count: number }>;
      findMany(args?: any): Promise<PoolStop[]>;
      deleteMany(args: { where: any }): Promise<{ count: number }>;
    };
    poolCompatibility: {
      upsert(args: { where: any; update: any; create: any }): Promise<PoolCompatibility>;
    };
  }
}

declare module 'ioredis' {
  export interface RedisOptions {
    host?: string;
    port?: number;
    password?: string;
    db?: number;
  }

  class Redis {
    constructor(url?: string);
    constructor(options?: RedisOptions);
    geoadd(key: string, longitude: number, latitude: number, member: string): Promise<number>;
    georadius(key: string, longitude: number, latitude: number, radius: number, unit: string): Promise<string[]>;
    publish(channel: string, message: string): Promise<number>;
    get(key: string): Promise<string | null>;
    set(key: string, value: string, mode?: string, duration?: number): Promise<string>;
    del(key: string): Promise<number>;
    disconnect(): void;
  }

  export default Redis;
}

declare module 'geolib' {
  export interface GeolibCoordinates {
    latitude: number;
    longitude: number;
  }

  export function getDistance(
    start: GeolibCoordinates,
    end: GeolibCoordinates
  ): number;

  export function getCenter(
    coords: GeolibCoordinates[]
  ): GeolibCoordinates | false;
}

declare module 'uuid' {
  export function v4(): string;
}

declare module 'kafkajs' {
  export interface KafkaConfig {
    clientId: string;
    brokers: string[];
    retry?: {
      retries?: number;
      initialRetryTime?: number;
      maxRetryTime?: number;
    };
  }

  export interface ProducerConfig {
    allowAutoTopicCreation?: boolean;
    transactionTimeout?: number;
  }

  export interface Message {
    key?: string;
    value: string;
    headers?: { [key: string]: string };
  }

  export interface Producer {
    connect(): Promise<void>;
    disconnect(): Promise<void>;
    send(args: { topic: string; messages: Message[] }): Promise<void>;
  }

  export class Kafka {
    constructor(config: KafkaConfig);
    producer(config?: ProducerConfig): Producer;
  }
}
