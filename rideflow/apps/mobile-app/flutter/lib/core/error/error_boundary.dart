import 'package:flutter/material.dart';

import '../di/injection.dart';
import 'error_handler.dart';

/// A widget that catches errors in its child widget tree and displays a fallback UI
class ErrorBoundary extends StatefulWidget {
  final Widget child;
  final Widget Function(Object error, StackTrace? stackTrace)? fallbackBuilder;
  final void Function(Object error, StackTrace? stackTrace)? onError;

  const ErrorBoundary({
    super.key,
    required this.child,
    this.fallbackBuilder,
    this.onError,
  });

  @override
  State<ErrorBoundary> createState() => _ErrorBoundaryState();
}

class _ErrorBoundaryState extends State<ErrorBoundary> {
  Object? _error;
  StackTrace? _stackTrace;

  @override
  void initState() {
    super.initState();
  }

  void _handleError(Object error, StackTrace? stackTrace) {
    setState(() {
      _error = error;
      _stackTrace = stackTrace;
    });

    // Report to error handler
    getIt<ErrorHandler>().handleError(error, stackTrace);

    // Call custom error handler if provided
    widget.onError?.call(error, stackTrace);
  }

  void _resetError() {
    setState(() {
      _error = null;
      _stackTrace = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null) {
      if (widget.fallbackBuilder != null) {
        return widget.fallbackBuilder!(_error!, _stackTrace);
      }
      return DefaultErrorWidget(
        error: _error!,
        stackTrace: _stackTrace,
        onRetry: _resetError,
      );
    }

    return _ErrorBoundaryInherited(
      state: this,
      child: widget.child,
    );
  }
}

class _ErrorBoundaryInherited extends InheritedWidget {
  final _ErrorBoundaryState state;

  const _ErrorBoundaryInherited({
    required this.state,
    required super.child,
  });

  static _ErrorBoundaryState? of(BuildContext context) {
    return context
        .dependOnInheritedWidgetOfExactType<_ErrorBoundaryInherited>()
        ?.state;
  }

  @override
  bool updateShouldNotify(_ErrorBoundaryInherited oldWidget) {
    return state != oldWidget.state;
  }
}

/// Extension to easily report errors to the nearest error boundary
extension ErrorBoundaryContext on BuildContext {
  void reportError(Object error, [StackTrace? stackTrace]) {
    final state = _ErrorBoundaryInherited.of(this);
    if (state != null) {
      state._handleError(error, stackTrace);
    } else {
      // No error boundary found, report directly to handler
      getIt<ErrorHandler>().handleError(error, stackTrace);
    }
  }
}

/// Default error widget shown when an error occurs
class DefaultErrorWidget extends StatelessWidget {
  final Object error;
  final StackTrace? stackTrace;
  final VoidCallback? onRetry;

  const DefaultErrorWidget({
    super.key,
    required this.error,
    this.stackTrace,
    this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(24),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.error_outline,
              size: 64,
              color: Theme.of(context).colorScheme.error,
            ),
            const SizedBox(height: 16),
            Text(
              'Something went wrong',
              style: Theme.of(context).textTheme.titleLarge,
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              'We apologize for the inconvenience. Please try again.',
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: Colors.grey,
                  ),
              textAlign: TextAlign.center,
            ),
            if (onRetry != null) ...[
              const SizedBox(height: 24),
              ElevatedButton.icon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh),
                label: const Text('Try Again'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// A widget that wraps async operations with error handling
class AsyncErrorBoundary extends StatelessWidget {
  final Future<Widget> Function() builder;
  final Widget? loadingWidget;
  final Widget Function(Object error, StackTrace? stackTrace)? errorBuilder;

  const AsyncErrorBoundary({
    super.key,
    required this.builder,
    this.loadingWidget,
    this.errorBuilder,
  });

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Widget>(
      future: builder(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return loadingWidget ??
              const Center(child: CircularProgressIndicator());
        }

        if (snapshot.hasError) {
          final error = snapshot.error!;
          final stackTrace = snapshot.stackTrace;

          getIt<ErrorHandler>().handleError(error, stackTrace);

          if (errorBuilder != null) {
            return errorBuilder!(error, stackTrace);
          }

          return DefaultErrorWidget(
            error: error,
            stackTrace: stackTrace,
          );
        }

        return snapshot.data ?? const SizedBox.shrink();
      },
    );
  }
}

/// Mixin for StatefulWidgets to easily handle errors
mixin ErrorHandlingMixin<T extends StatefulWidget> on State<T> {
  bool _hasError = false;
  Object? _error;
  StackTrace? _stackTrace;

  bool get hasError => _hasError;
  Object? get error => _error;
  StackTrace? get stackTrace => _stackTrace;

  void handleError(Object error, [StackTrace? stackTrace]) {
    setState(() {
      _hasError = true;
      _error = error;
      _stackTrace = stackTrace;
    });

    getIt<ErrorHandler>().handleError(error, stackTrace);
  }

  void clearError() {
    setState(() {
      _hasError = false;
      _error = null;
      _stackTrace = null;
    });
  }

  Future<T?> runSafely<T>(Future<T> Function() operation) async {
    try {
      return await operation();
    } catch (e, st) {
      handleError(e, st);
      return null;
    }
  }
}
