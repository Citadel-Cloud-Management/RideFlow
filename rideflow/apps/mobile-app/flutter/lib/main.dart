import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:sentry_flutter/sentry_flutter.dart';

import 'app.dart';
import 'core/di/injection.dart';
import 'core/error/error_handler.dart';
import 'core/offline/offline_storage_service.dart';
import 'services/push_notification_service.dart';

Future<void> main() async {
  // Run app inside zone for error handling
  await runZonedGuarded<Future<void>>(
    () async {
      WidgetsFlutterBinding.ensureInitialized();

      // Initialize Hive for local storage
      await Hive.initFlutter();

      // Initialize dependency injection
      await configureDependencies();

      // Initialize offline storage
      await getIt<OfflineStorageService>().initialize();

      // Initialize push notifications
      await getIt<PushNotificationService>().initialize();

      // Initialize Sentry for crash reporting
      await SentryFlutter.init(
        (options) {
          options.dsn = const String.fromEnvironment(
            'SENTRY_DSN',
            defaultValue: '',
          );
          options.environment = kReleaseMode ? 'production' : 'development';
          options.tracesSampleRate = kReleaseMode ? 0.2 : 1.0;
          options.attachScreenshot = true;
          options.attachViewHierarchy = true;
          options.enableAutoSessionTracking = true;
          options.enableAutoNativeBreadcrumbs = true;

          // Configure release info
          options.release = '1.0.0+1';
          options.dist = '1';
        },
      );

      // Set up Flutter error handling
      FlutterError.onError = (FlutterErrorDetails details) {
        FlutterError.presentError(details);
        getIt<ErrorHandler>().handleFlutterError(details);
      };

      // Handle platform dispatcher errors
      PlatformDispatcher.instance.onError = (error, stack) {
        getIt<ErrorHandler>().handleError(error, stack);
        return true;
      };

      runApp(
        SentryUserInteractionWidget(
          child: MultiBlocProvider(
            providers: [
              // Add global bloc providers here
            ],
            child: const RideFlowApp(),
          ),
        ),
      );
    },
    (error, stackTrace) {
      // Catch any errors not handled elsewhere
      getIt<ErrorHandler>().handleError(error, stackTrace);
    },
  );
}
