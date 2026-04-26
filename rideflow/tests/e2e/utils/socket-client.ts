import { io, Socket } from 'socket.io-client';
import { config } from '../config';

/**
 * WebSocket Client for E2E Tests
 * Handles real-time communication testing
 */
export class SocketClient {
  private socket: Socket | null = null;
  private eventHandlers: Map<string, Function[]> = new Map();
  private receivedEvents: Array<{ event: string; data: any; timestamp: number }> = [];

  constructor(private baseUrl: string = config.services.apiGateway) {}

  connect(token: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = io(this.baseUrl, {
        auth: { token },
        transports: ['websocket'],
        timeout: config.timeouts.short,
      });

      this.socket.on('connect', () => {
        console.log('Socket connected:', this.socket?.id);
        resolve();
      });

      this.socket.on('connect_error', (error) => {
        console.error('Socket connection error:', error);
        reject(error);
      });

      // Listen for all events and store them
      this.socket.onAny((event, data) => {
        this.receivedEvents.push({ event, data, timestamp: Date.now() });
        const handlers = this.eventHandlers.get(event) || [];
        handlers.forEach((handler) => handler(data));
      });
    });
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.eventHandlers.clear();
    this.receivedEvents = [];
  }

  emit(event: string, data: any): void {
    if (!this.socket) {
      throw new Error('Socket not connected');
    }
    this.socket.emit(event, data);
  }

  on(event: string, handler: Function): void {
    const handlers = this.eventHandlers.get(event) || [];
    handlers.push(handler);
    this.eventHandlers.set(event, handlers);
  }

  off(event: string, handler?: Function): void {
    if (!handler) {
      this.eventHandlers.delete(event);
    } else {
      const handlers = this.eventHandlers.get(event) || [];
      const index = handlers.indexOf(handler);
      if (index > -1) {
        handlers.splice(index, 1);
        this.eventHandlers.set(event, handlers);
      }
    }
  }

  // Wait for specific event
  waitForEvent(
    event: string,
    timeout: number = config.timeouts.medium
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timeout waiting for event: ${event}`));
      }, timeout);

      const handler = (data: any) => {
        clearTimeout(timer);
        this.off(event, handler);
        resolve(data);
      };

      this.on(event, handler);
    });
  }

  // Wait for event matching condition
  waitForEventMatching(
    event: string,
    condition: (data: any) => boolean,
    timeout: number = config.timeouts.medium
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timeout waiting for event matching condition: ${event}`));
      }, timeout);

      const handler = (data: any) => {
        if (condition(data)) {
          clearTimeout(timer);
          this.off(event, handler);
          resolve(data);
        }
      };

      this.on(event, handler);
    });
  }

  // Get all received events
  getReceivedEvents(): Array<{ event: string; data: any; timestamp: number }> {
    return [...this.receivedEvents];
  }

  // Get events by name
  getEventsByName(event: string): any[] {
    return this.receivedEvents
      .filter((e) => e.event === event)
      .map((e) => e.data);
  }

  // Clear received events
  clearEvents(): void {
    this.receivedEvents = [];
  }

  // Check if connected
  isConnected(): boolean {
    return this.socket?.connected ?? false;
  }

  // Get socket ID
  getSocketId(): string | undefined {
    return this.socket?.id;
  }
}

// Factory function for creating socket clients
export function createSocketClient(token: string): Promise<SocketClient> {
  const client = new SocketClient();
  return client.connect(token).then(() => client);
}
