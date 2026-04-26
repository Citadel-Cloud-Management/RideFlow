import axios, { AxiosInstance, AxiosResponse } from 'axios';
import { config } from '../config';

/**
 * API Client for E2E Tests
 * Provides authenticated HTTP client for service interactions
 */
export class ApiClient {
  private client: AxiosInstance;
  private token: string | null = null;

  constructor(baseURL: string = config.services.apiGateway) {
    this.client = axios.create({
      baseURL,
      timeout: config.timeouts.medium,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Add auth token to requests
    this.client.interceptors.request.use((config) => {
      if (this.token) {
        config.headers.Authorization = `Bearer ${this.token}`;
      }
      return config;
    });

    // Log responses for debugging
    this.client.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response) {
          console.error(`API Error: ${error.response.status}`, error.response.data);
        }
        return Promise.reject(error);
      }
    );
  }

  setToken(token: string): void {
    this.token = token;
  }

  clearToken(): void {
    this.token = null;
  }

  getToken(): string | null {
    return this.token;
  }

  async get<T = any>(url: string, params?: any): Promise<AxiosResponse<T>> {
    return this.client.get(url, { params });
  }

  async post<T = any>(url: string, data?: any): Promise<AxiosResponse<T>> {
    return this.client.post(url, data);
  }

  async put<T = any>(url: string, data?: any): Promise<AxiosResponse<T>> {
    return this.client.put(url, data);
  }

  async patch<T = any>(url: string, data?: any): Promise<AxiosResponse<T>> {
    return this.client.patch(url, data);
  }

  async delete<T = any>(url: string): Promise<AxiosResponse<T>> {
    return this.client.delete(url);
  }
}

// Singleton instances for different service clients
export const apiClient = new ApiClient();
export const authClient = new ApiClient(config.services.authService);
export const userClient = new ApiClient(config.services.userService);
export const driverClient = new ApiClient(config.services.driverService);
export const rideClient = new ApiClient(config.services.rideService);
export const matchingClient = new ApiClient(config.services.matchingService);
export const pricingClient = new ApiClient(config.services.pricingService);
export const paymentClient = new ApiClient(config.services.paymentService);
