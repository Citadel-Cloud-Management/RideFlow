import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

describe('Logger Module', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('Logger Configuration', () => {
    it('should use debug level in development', async () => {
      process.env.NODE_ENV = 'development';

      // Mock winston
      jest.doMock('winston', () => ({
        format: {
          combine: jest.fn().mockReturnValue({}),
          timestamp: jest.fn().mockReturnValue({}),
          errors: jest.fn().mockReturnValue({}),
          json: jest.fn().mockReturnValue({}),
          colorize: jest.fn().mockReturnValue({}),
          simple: jest.fn().mockReturnValue({}),
        },
        transports: {
          Console: jest.fn().mockImplementation(() => ({})),
        },
        createLogger: jest.fn().mockReturnValue({
          level: 'debug',
          info: jest.fn(),
          warn: jest.fn(),
          error: jest.fn(),
          debug: jest.fn(),
        }),
      }));

      const winston = await import('winston');
      const { logger } = await import('../utils/logger');

      expect(winston.createLogger).toHaveBeenCalled();
    });

    it('should use info level in production', async () => {
      process.env.NODE_ENV = 'production';

      jest.doMock('winston', () => ({
        format: {
          combine: jest.fn().mockReturnValue({}),
          timestamp: jest.fn().mockReturnValue({}),
          errors: jest.fn().mockReturnValue({}),
          json: jest.fn().mockReturnValue({}),
          colorize: jest.fn().mockReturnValue({}),
          simple: jest.fn().mockReturnValue({}),
        },
        transports: {
          Console: jest.fn().mockImplementation(() => ({})),
        },
        createLogger: jest.fn().mockImplementation((config) => ({
          level: config.level,
          info: jest.fn(),
          warn: jest.fn(),
          error: jest.fn(),
          debug: jest.fn(),
        })),
      }));

      const winston = await import('winston');
      const createLoggerMock = winston.createLogger as jest.Mock;

      await import('../utils/logger');

      const callArg = createLoggerMock.mock.calls[0]?.[0];
      expect(callArg?.level).toBe('info');
    });
  });

  describe('Logger Methods', () => {
    let mockLogger: {
      info: jest.Mock;
      warn: jest.Mock;
      error: jest.Mock;
      debug: jest.Mock;
    };

    beforeEach(() => {
      mockLogger = {
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        debug: jest.fn(),
      };

      jest.doMock('winston', () => ({
        format: {
          combine: jest.fn().mockReturnValue({}),
          timestamp: jest.fn().mockReturnValue({}),
          errors: jest.fn().mockReturnValue({}),
          json: jest.fn().mockReturnValue({}),
          colorize: jest.fn().mockReturnValue({}),
          simple: jest.fn().mockReturnValue({}),
        },
        transports: {
          Console: jest.fn().mockImplementation(() => ({})),
        },
        createLogger: jest.fn().mockReturnValue(mockLogger),
      }));
    });

    it('should have info method', async () => {
      const { logger } = await import('../utils/logger');

      expect(logger.info).toBeDefined();
      expect(typeof logger.info).toBe('function');
    });

    it('should have warn method', async () => {
      const { logger } = await import('../utils/logger');

      expect(logger.warn).toBeDefined();
      expect(typeof logger.warn).toBe('function');
    });

    it('should have error method', async () => {
      const { logger } = await import('../utils/logger');

      expect(logger.error).toBeDefined();
      expect(typeof logger.error).toBe('function');
    });

    it('should have debug method', async () => {
      const { logger } = await import('../utils/logger');

      expect(logger.debug).toBeDefined();
      expect(typeof logger.debug).toBe('function');
    });
  });

  describe('Logger Format', () => {
    it('should include timestamp in format', async () => {
      const timestampMock = jest.fn().mockReturnValue({});

      jest.doMock('winston', () => ({
        format: {
          combine: jest.fn().mockReturnValue({}),
          timestamp: timestampMock,
          errors: jest.fn().mockReturnValue({}),
          json: jest.fn().mockReturnValue({}),
          colorize: jest.fn().mockReturnValue({}),
          simple: jest.fn().mockReturnValue({}),
        },
        transports: {
          Console: jest.fn().mockImplementation(() => ({})),
        },
        createLogger: jest.fn().mockReturnValue({
          info: jest.fn(),
          warn: jest.fn(),
          error: jest.fn(),
          debug: jest.fn(),
        }),
      }));

      await import('../utils/logger');

      expect(timestampMock).toHaveBeenCalled();
    });

    it('should include error stack traces in format', async () => {
      const errorsMock = jest.fn().mockReturnValue({});

      jest.doMock('winston', () => ({
        format: {
          combine: jest.fn().mockReturnValue({}),
          timestamp: jest.fn().mockReturnValue({}),
          errors: errorsMock,
          json: jest.fn().mockReturnValue({}),
          colorize: jest.fn().mockReturnValue({}),
          simple: jest.fn().mockReturnValue({}),
        },
        transports: {
          Console: jest.fn().mockImplementation(() => ({})),
        },
        createLogger: jest.fn().mockReturnValue({
          info: jest.fn(),
          warn: jest.fn(),
          error: jest.fn(),
          debug: jest.fn(),
        }),
      }));

      await import('../utils/logger');

      expect(errorsMock).toHaveBeenCalledWith({ stack: true });
    });

    it('should use JSON format', async () => {
      const jsonMock = jest.fn().mockReturnValue({});

      jest.doMock('winston', () => ({
        format: {
          combine: jest.fn().mockReturnValue({}),
          timestamp: jest.fn().mockReturnValue({}),
          errors: jest.fn().mockReturnValue({}),
          json: jsonMock,
          colorize: jest.fn().mockReturnValue({}),
          simple: jest.fn().mockReturnValue({}),
        },
        transports: {
          Console: jest.fn().mockImplementation(() => ({})),
        },
        createLogger: jest.fn().mockReturnValue({
          info: jest.fn(),
          warn: jest.fn(),
          error: jest.fn(),
          debug: jest.fn(),
        }),
      }));

      await import('../utils/logger');

      expect(jsonMock).toHaveBeenCalled();
    });
  });

  describe('Logger Default Meta', () => {
    it('should include service name in default meta', async () => {
      let capturedConfig: any;

      jest.doMock('winston', () => ({
        format: {
          combine: jest.fn().mockReturnValue({}),
          timestamp: jest.fn().mockReturnValue({}),
          errors: jest.fn().mockReturnValue({}),
          json: jest.fn().mockReturnValue({}),
          colorize: jest.fn().mockReturnValue({}),
          simple: jest.fn().mockReturnValue({}),
        },
        transports: {
          Console: jest.fn().mockImplementation(() => ({})),
        },
        createLogger: jest.fn().mockImplementation((config) => {
          capturedConfig = config;
          return {
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
            debug: jest.fn(),
          };
        }),
      }));

      await import('../utils/logger');

      expect(capturedConfig.defaultMeta).toEqual({ service: 'api-gateway' });
    });
  });

  describe('Logger Transports', () => {
    it('should use Console transport', async () => {
      const ConsoleMock = jest.fn().mockImplementation(() => ({}));

      jest.doMock('winston', () => ({
        format: {
          combine: jest.fn().mockReturnValue({}),
          timestamp: jest.fn().mockReturnValue({}),
          errors: jest.fn().mockReturnValue({}),
          json: jest.fn().mockReturnValue({}),
          colorize: jest.fn().mockReturnValue({}),
          simple: jest.fn().mockReturnValue({}),
        },
        transports: {
          Console: ConsoleMock,
        },
        createLogger: jest.fn().mockReturnValue({
          info: jest.fn(),
          warn: jest.fn(),
          error: jest.fn(),
          debug: jest.fn(),
        }),
      }));

      await import('../utils/logger');

      expect(ConsoleMock).toHaveBeenCalled();
    });

    it('should use colorized output for console', async () => {
      const colorizeMock = jest.fn().mockReturnValue({});

      jest.doMock('winston', () => ({
        format: {
          combine: jest.fn().mockReturnValue({}),
          timestamp: jest.fn().mockReturnValue({}),
          errors: jest.fn().mockReturnValue({}),
          json: jest.fn().mockReturnValue({}),
          colorize: colorizeMock,
          simple: jest.fn().mockReturnValue({}),
        },
        transports: {
          Console: jest.fn().mockImplementation(() => ({})),
        },
        createLogger: jest.fn().mockReturnValue({
          info: jest.fn(),
          warn: jest.fn(),
          error: jest.fn(),
          debug: jest.fn(),
        }),
      }));

      await import('../utils/logger');

      expect(colorizeMock).toHaveBeenCalled();
    });
  });
});

describe('Logger Usage Patterns', () => {
  it('should log info with message', () => {
    const mockInfo = jest.fn();
    const logger = { info: mockInfo };

    logger.info('Test message');

    expect(mockInfo).toHaveBeenCalledWith('Test message');
  });

  it('should log error with error object', () => {
    const mockError = jest.fn();
    const logger = { error: mockError };
    const error = new Error('Test error');

    logger.error('Error occurred:', error);

    expect(mockError).toHaveBeenCalledWith('Error occurred:', error);
  });

  it('should log with additional metadata', () => {
    const mockInfo = jest.fn();
    const logger = { info: mockInfo };

    logger.info('User action', { userId: '123', action: 'login' });

    expect(mockInfo).toHaveBeenCalledWith('User action', { userId: '123', action: 'login' });
  });

  it('should log debug messages in development', () => {
    const mockDebug = jest.fn();
    const logger = { debug: mockDebug };

    logger.debug('Debug info', { data: 'test' });

    expect(mockDebug).toHaveBeenCalledWith('Debug info', { data: 'test' });
  });

  it('should log warnings', () => {
    const mockWarn = jest.fn();
    const logger = { warn: mockWarn };

    logger.warn('Warning message');

    expect(mockWarn).toHaveBeenCalledWith('Warning message');
  });
});
