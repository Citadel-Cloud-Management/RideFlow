import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:injectable/injectable.dart';
import 'package:logger/logger.dart';
import 'package:sentry_flutter/sentry_flutter.dart';

/// Severity levels for error reporting
enum ErrorSeverity {
  debug,
  info,
  warning,
  error,
  fatal,
}

/// Custom error context for better debugging
class ErrorContext {
  final String? screen;
  final String? action;
  final String? userId;
  final Map<String, dynamic>? extra;

  ErrorContext({
    this.screen,
    this.action,
    this.userId,
    this.extra,
  });

  Map<String, dynamic> toMap() {
    return {
      if (screen != null) 'screen': screen,
      if (action != null) 'action': action,
      if (userId != null) 'user_id': userId,
      ...?extra,
    };
  }
}

/// Centralized error handler with Sentry integration
@lazySingleton
class ErrorHandler {
  final Logger _logger = Logger(
    printer: PrettyPrinter(
      methodCount: 3,
      errorMethodCount: 8,
      lineLength: 120,
      colors: true,
      printEmojis: true,
      dateTimeFormat: DateTimeFormat.onlyTime,
    ),
  );

  String? _currentUserId;
  String? _currentScreen;
  final List<Breadcrumb> _breadcrumbs = [];

  /// Set the current user for error tracking
  void setUser(String? userId, {String? email, String? username}) {
    _currentUserId = userId;

    if (userId != null) {
      Sentry.configureScope((scope) {
        scope.setUser(SentryUser(
          id: userId,
          email: email,
          username: username,
        ));
      });
    } else {
      Sentry.configureScope((scope) {
        scope.setUser(null);
      });
    }
  }

  /// Set the current screen for context
  void setCurrentScreen(String screenName) {
    _currentScreen = screenName;
    addBreadcrumb(
      message: 'Navigated to $screenName',
      category: 'navigation',
    );

    Sentry.configureScope((scope) {
      scope.setTag('screen', screenName);
    });
  }

  /// Add a breadcrumb for debugging
  void addBreadcrumb({
    required String message,
    String? category,
    Map<String, dynamic>? data,
    SentryLevel? level,
  }) {
    final breadcrumb = Breadcrumb(
      message: message,
      category: category,
      data: data,
      level: level ?? SentryLevel.info,
      timestamp: DateTime.now(),
    );

    _breadcrumbs.add(breadcrumb);

    // Keep only last 100 breadcrumbs
    if (_breadcrumbs.length > 100) {
      _breadcrumbs.removeAt(0);
    }

    Sentry.addBreadcrumb(breadcrumb);
  }

  /// Handle Flutter framework errors
  void handleFlutterError(FlutterErrorDetails details) {
    _logger.e(
      'Flutter Error: ${details.exceptionAsString()}',
      error: details.exception,
      stackTrace: details.stack,
    );

    // Report to Sentry
    Sentry.captureException(
      details.exception,
      stackTrace: details.stack,
      withScope: (scope) {
        scope.setTag('error_type', 'flutter_framework');
        scope.setTag('library', details.library ?? 'unknown');
        if (_currentScreen != null) {
          scope.setTag('screen', _currentScreen!);
        }
        scope.setLevel(SentryLevel.error);
      },
    );
  }

  /// Handle general errors
  Future<void> handleError(
    dynamic error,
    StackTrace? stackTrace, {
    ErrorSeverity severity = ErrorSeverity.error,
    ErrorContext? context,
  }) async {
    // Log locally
    _logError(error, stackTrace, severity);

    // Don't report debug/info level in production
    if (kReleaseMode && (severity == ErrorSeverity.debug || severity == ErrorSeverity.info)) {
      return;
    }

    // Report to Sentry
    await Sentry.captureException(
      error,
      stackTrace: stackTrace,
      withScope: (scope) {
        scope.setLevel(_mapSeverityToSentryLevel(severity));

        if (_currentScreen != null) {
          scope.setTag('screen', _currentScreen!);
        }

        if (context != null) {
          final contextMap = context.toMap();
          for (final entry in contextMap.entries) {
            scope.setExtra(entry.key, entry.value);
          }
        }

        // Add error type tags
        _setErrorTypeTags(scope, error);
      },
    );
  }

  /// Handle API/network errors
  Future<void> handleApiError(
    DioException error, {
    String? endpoint,
    String? method,
  }) async {
    addBreadcrumb(
      message: 'API Error: ${error.type}',
      category: 'http',
      data: {
        'url': error.requestOptions.uri.toString(),
        'method': error.requestOptions.method,
        'status_code': error.response?.statusCode,
      },
      level: SentryLevel.error,
    );

    // Don't report network connectivity issues
    if (error.type == DioExceptionType.connectionError ||
        error.type == DioExceptionType.connectionTimeout) {
      _logger.w('Network error: ${error.message}');
      return;
    }

    // Don't report 4xx client errors (except 401, 403)
    final statusCode = error.response?.statusCode;
    if (statusCode != null && statusCode >= 400 && statusCode < 500) {
      if (statusCode != 401 && statusCode != 403) {
        _logger.w('Client error: $statusCode - ${error.message}');
        return;
      }
    }

    await Sentry.captureException(
      error,
      stackTrace: error.stackTrace,
      withScope: (scope) {
        scope.setTag('error_type', 'api');
        scope.setTag('http_method', error.requestOptions.method);
        scope.setTag('endpoint', endpoint ?? error.requestOptions.path);

        if (statusCode != null) {
          scope.setTag('status_code', statusCode.toString());
        }

        scope.setExtra('url', error.requestOptions.uri.toString());
        scope.setExtra('request_headers', error.requestOptions.headers);

        if (error.response?.data != null) {
          scope.setExtra('response_body', error.response?.data);
        }
      },
    );
  }

  /// Log a message (not an error)
  void logMessage(
    String message, {
    ErrorSeverity severity = ErrorSeverity.info,
    Map<String, dynamic>? extras,
  }) {
    switch (severity) {
      case ErrorSeverity.debug:
        _logger.d(message);
        break;
      case ErrorSeverity.info:
        _logger.i(message);
        break;
      case ErrorSeverity.warning:
        _logger.w(message);
        break;
      case ErrorSeverity.error:
      case ErrorSeverity.fatal:
        _logger.e(message);
        break;
    }

    if (kReleaseMode && severity.index >= ErrorSeverity.warning.index) {
      Sentry.captureMessage(
        message,
        level: _mapSeverityToSentryLevel(severity),
        withScope: (scope) {
          if (extras != null) {
            for (final entry in extras.entries) {
              scope.setExtra(entry.key, entry.value);
            }
          }
        },
      );
    }
  }

  /// Capture a custom event for analytics
  void captureEvent(
    String eventName, {
    Map<String, dynamic>? data,
  }) {
    addBreadcrumb(
      message: eventName,
      category: 'event',
      data: data,
    );
  }

  /// Start a performance transaction
  ISentrySpan? startTransaction(String name, String operation) {
    if (!kReleaseMode) return null;

    final transaction = Sentry.startTransaction(
      name,
      operation,
      bindToScope: true,
    );

    return transaction;
  }

  /// Wrap an async operation with error handling
  Future<T?> runWithErrorHandling<T>(
    Future<T> Function() operation, {
    String? operationName,
    ErrorContext? context,
    T? defaultValue,
  }) async {
    try {
      return await operation();
    } catch (error, stackTrace) {
      await handleError(
        error,
        stackTrace,
        context: context ?? ErrorContext(action: operationName),
      );
      return defaultValue;
    }
  }

  void _logError(dynamic error, StackTrace? stackTrace, ErrorSeverity severity) {
    switch (severity) {
      case ErrorSeverity.debug:
        _logger.d(error.toString(), stackTrace: stackTrace);
        break;
      case ErrorSeverity.info:
        _logger.i(error.toString(), stackTrace: stackTrace);
        break;
      case ErrorSeverity.warning:
        _logger.w(error.toString(), error: error, stackTrace: stackTrace);
        break;
      case ErrorSeverity.error:
        _logger.e(error.toString(), error: error, stackTrace: stackTrace);
        break;
      case ErrorSeverity.fatal:
        _logger.f(error.toString(), error: error, stackTrace: stackTrace);
        break;
    }
  }

  SentryLevel _mapSeverityToSentryLevel(ErrorSeverity severity) {
    switch (severity) {
      case ErrorSeverity.debug:
        return SentryLevel.debug;
      case ErrorSeverity.info:
        return SentryLevel.info;
      case ErrorSeverity.warning:
        return SentryLevel.warning;
      case ErrorSeverity.error:
        return SentryLevel.error;
      case ErrorSeverity.fatal:
        return SentryLevel.fatal;
    }
  }

  void _setErrorTypeTags(Scope scope, dynamic error) {
    if (error is DioException) {
      scope.setTag('error_type', 'network');
    } else if (error is FormatException) {
      scope.setTag('error_type', 'format');
    } else if (error is TypeError) {
      scope.setTag('error_type', 'type');
    } else if (error is StateError) {
      scope.setTag('error_type', 'state');
    } else if (error is ArgumentError) {
      scope.setTag('error_type', 'argument');
    } else if (error is SocketException) {
      scope.setTag('error_type', 'socket');
    } else if (error is TimeoutException) {
      scope.setTag('error_type', 'timeout');
    } else {
      scope.setTag('error_type', error.runtimeType.toString());
    }
  }

  /// Clear all breadcrumbs
  void clearBreadcrumbs() {
    _breadcrumbs.clear();
    Sentry.configureScope((scope) {
      scope.clearBreadcrumbs();
    });
  }

  /// Flush pending events to Sentry
  Future<void> flush() async {
    await Sentry.close();
  }
}
