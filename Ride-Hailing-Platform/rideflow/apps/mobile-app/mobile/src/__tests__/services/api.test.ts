import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '@/services/api';

// Mock axios and AsyncStorage
jest.mock('axios');
jest.mock('@react-native-async-storage/async-storage');

describe('API Service', () => {
  const mockAxiosCreate = axios.create as jest.Mock;
  const mockAxiosInstance = {
    interceptors: {
      request: { use: jest.fn() },
      response: { use: jest.fn() },
    },
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockAxiosCreate.mockReturnValue(mockAxiosInstance);
  });

  describe('Configuration', () => {
    it('creates axios instance with correct base configuration', () => {
      // Re-import to trigger axios.create
      jest.isolateModules(() => {
        require('@/services/api');
      });

      expect(mockAxiosCreate).toHaveBeenCalledWith({
        baseURL: 'http://localhost:3000/api/v1',
        timeout: 15000,
        headers: {
          'Content-Type': 'application/json',
        },
      });
    });
  });

  describe('Request Interceptor', () => {
    let requestInterceptor: any;

    beforeEach(() => {
      // Get the request interceptor
      const interceptorCalls = mockAxiosInstance.interceptors.request.use.mock.calls;
      if (interceptorCalls.length > 0) {
        requestInterceptor = interceptorCalls[0][0];
      }
    });

    it('adds authorization header when token exists', async () => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue('mock-token');

      const config = {
        headers: {},
      };

      const result = await requestInterceptor(config);

      expect(AsyncStorage.getItem).toHaveBeenCalledWith('token');
      expect(result.headers.Authorization).toBe('Bearer mock-token');
    });

    it('does not add authorization header when token is missing', async () => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);

      const config = {
        headers: {},
      };

      const result = await requestInterceptor(config);

      expect(result.headers.Authorization).toBeUndefined();
    });

    it('handles errors in request interceptor', async () => {
      const error = new Error('Request error');

      const errorHandler = mockAxiosInstance.interceptors.request.use.mock.calls[0][1];

      try {
        await errorHandler(error);
        fail('Should have thrown error');
      } catch (e) {
        expect(e).toBe(error);
      }
    });
  });

  describe('Response Interceptor', () => {
    let responseInterceptor: any;
    let responseErrorHandler: any;

    beforeEach(() => {
      // Get the response interceptor
      const interceptorCalls = mockAxiosInstance.interceptors.response.use.mock.calls;
      if (interceptorCalls.length > 0) {
        responseInterceptor = interceptorCalls[0][0];
        responseErrorHandler = interceptorCalls[0][1];
      }
    });

    it('returns response as-is on success', () => {
      const response = { data: { success: true } };
      const result = responseInterceptor(response);
      expect(result).toBe(response);
    });

    it('handles 401 errors by clearing auth data', async () => {
      const error = {
        response: {
          status: 401,
        },
      };

      try {
        await responseErrorHandler(error);
        fail('Should have thrown error');
      } catch (e) {
        expect(AsyncStorage.removeItem).toHaveBeenCalledWith('token');
        expect(AsyncStorage.removeItem).toHaveBeenCalledWith('user');
        expect(e).toBe(error);
      }
    });

    it('handles other errors without clearing auth', async () => {
      const error = {
        response: {
          status: 500,
        },
      };

      try {
        await responseErrorHandler(error);
        fail('Should have thrown error');
      } catch (e) {
        expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
        expect(e).toBe(error);
      }
    });

    it('handles errors without response object', async () => {
      const error = new Error('Network error');

      try {
        await responseErrorHandler(error);
        fail('Should have thrown error');
      } catch (e) {
        expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
        expect(e).toBe(error);
      }
    });
  });

  describe('API Methods', () => {
    it('makes GET requests', async () => {
      const mockResponse = { data: { success: true } };
      mockAxiosInstance.get.mockResolvedValue(mockResponse);

      await api.get('/test-endpoint');

      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/test-endpoint');
    });

    it('makes POST requests', async () => {
      const mockResponse = { data: { success: true } };
      const requestData = { key: 'value' };
      mockAxiosInstance.post.mockResolvedValue(mockResponse);

      await api.post('/test-endpoint', requestData);

      expect(mockAxiosInstance.post).toHaveBeenCalledWith('/test-endpoint', requestData);
    });

    it('makes PUT requests', async () => {
      const mockResponse = { data: { success: true } };
      const requestData = { key: 'updated-value' };
      mockAxiosInstance.put.mockResolvedValue(mockResponse);

      await api.put('/test-endpoint', requestData);

      expect(mockAxiosInstance.put).toHaveBeenCalledWith('/test-endpoint', requestData);
    });

    it('makes DELETE requests', async () => {
      const mockResponse = { data: { success: true } };
      mockAxiosInstance.delete.mockResolvedValue(mockResponse);

      await api.delete('/test-endpoint');

      expect(mockAxiosInstance.delete).toHaveBeenCalledWith('/test-endpoint');
    });
  });

  describe('Error Handling', () => {
    it('handles network errors', async () => {
      const networkError = new Error('Network Error');
      mockAxiosInstance.get.mockRejectedValue(networkError);

      try {
        await api.get('/test-endpoint');
        fail('Should have thrown error');
      } catch (error) {
        expect(error).toBe(networkError);
      }
    });

    it('handles timeout errors', async () => {
      const timeoutError = { code: 'ECONNABORTED', message: 'timeout of 15000ms exceeded' };
      mockAxiosInstance.get.mockRejectedValue(timeoutError);

      try {
        await api.get('/test-endpoint');
        fail('Should have thrown error');
      } catch (error) {
        expect(error).toBe(timeoutError);
      }
    });

    it('handles API error responses', async () => {
      const apiError = {
        response: {
          status: 400,
          data: {
            error: {
              message: 'Bad Request',
            },
          },
        },
      };
      mockAxiosInstance.post.mockRejectedValue(apiError);

      try {
        await api.post('/test-endpoint', {});
        fail('Should have thrown error');
      } catch (error) {
        expect(error).toBe(apiError);
      }
    });
  });

  describe('Custom Headers', () => {
    it('allows custom headers in requests', async () => {
      const mockResponse = { data: { success: true } };
      mockAxiosInstance.post.mockResolvedValue(mockResponse);

      const customHeaders = {
        'x-custom-header': 'custom-value',
      };

      await api.post('/test-endpoint', {}, { headers: customHeaders });

      expect(mockAxiosInstance.post).toHaveBeenCalledWith(
        '/test-endpoint',
        {},
        { headers: customHeaders }
      );
    });

    it('merges custom headers with authorization header', async () => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue('mock-token');

      const config = {
        headers: {
          'x-custom-header': 'custom-value',
        },
      };

      const interceptorCalls = mockAxiosInstance.interceptors.request.use.mock.calls;
      const requestInterceptor = interceptorCalls[0][0];

      const result = await requestInterceptor(config);

      expect(result.headers.Authorization).toBe('Bearer mock-token');
      expect(result.headers['x-custom-header']).toBe('custom-value');
    });
  });

  describe('Request Cancellation', () => {
    it('supports request cancellation', () => {
      const CancelToken = axios.CancelToken;
      const source = CancelToken?.source();

      expect(source).toBeDefined();
      if (source) {
        expect(typeof source.cancel).toBe('function');
      }
    });
  });
});
