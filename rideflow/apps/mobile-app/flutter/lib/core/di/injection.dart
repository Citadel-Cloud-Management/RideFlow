import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import 'package:get_it/get_it.dart';
import 'package:injectable/injectable.dart';

import '../deep_linking/deep_link_handler.dart';
import '../error/error_handler.dart';
import '../network/api_client.dart';
import '../offline/connectivity_bloc.dart';
import '../offline/offline_storage_service.dart';
import '../offline/sync_service.dart';
import '../router/app_router.dart';
import '../../services/app_update_service.dart';
import '../../services/biometric_service.dart';
import '../../services/push_notification_service.dart';

final getIt = GetIt.instance;

/// Configure dependency injection
@InjectableInit()
Future<void> configureDependencies() async {
  // Core
  getIt.registerLazySingleton<ErrorHandler>(() => ErrorHandler());

  // Network
  getIt.registerLazySingleton<Dio>(() => _createDio());
  getIt.registerLazySingleton<ApiClient>(() => ApiClient(getIt<Dio>()));

  // Storage
  getIt.registerLazySingleton<OfflineStorageService>(() => OfflineStorageService());

  // Sync
  getIt.registerLazySingleton<SyncService>(
    () => SyncService(getIt<OfflineStorageService>(), getIt<ApiClient>()),
  );

  // Connectivity
  getIt.registerLazySingleton<Connectivity>(() => Connectivity());
  getIt.registerFactory<ConnectivityBloc>(
    () => ConnectivityBloc(
      getIt<Connectivity>(),
      getIt<SyncService>(),
      getIt<OfflineStorageService>(),
    ),
  );

  // Services
  getIt.registerLazySingleton<PushNotificationService>(() => PushNotificationService());
  getIt.registerLazySingleton<BiometricService>(() => BiometricService());
  getIt.registerLazySingleton<AppUpdateService>(() => AppUpdateService(getIt<Dio>()));
  getIt.registerLazySingleton<DeepLinkHandler>(() => DeepLinkHandler());

  // Navigation
  getIt.registerLazySingleton<AppRouter>(() => AppRouter());
}

Dio _createDio() {
  final dio = Dio(BaseOptions(
    baseUrl: const String.fromEnvironment(
      'API_BASE_URL',
      defaultValue: 'https://api.rideflow.app',
    ),
    connectTimeout: const Duration(seconds: 30),
    receiveTimeout: const Duration(seconds: 30),
    sendTimeout: const Duration(seconds: 30),
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
  ));

  // Add interceptors
  dio.interceptors.addAll([
    _AuthInterceptor(),
    _LoggingInterceptor(),
    _ErrorInterceptor(),
  ]);

  return dio;
}

/// Interceptor for adding auth token to requests
class _AuthInterceptor extends Interceptor {
  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) async {
    // TODO: Get auth token from secure storage and add to headers
    // final token = await getIt<AuthService>().getToken();
    // if (token != null) {
    //   options.headers['Authorization'] = 'Bearer $token';
    // }
    handler.next(options);
  }
}

/// Interceptor for logging requests and responses
class _LoggingInterceptor extends Interceptor {
  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    getIt<ErrorHandler>().addBreadcrumb(
      message: '${options.method} ${options.path}',
      category: 'http',
      data: {
        'url': options.uri.toString(),
        'method': options.method,
      },
    );
    handler.next(options);
  }

  @override
  void onResponse(Response response, ResponseInterceptorHandler handler) {
    getIt<ErrorHandler>().addBreadcrumb(
      message: 'Response ${response.statusCode}',
      category: 'http',
      data: {
        'url': response.requestOptions.uri.toString(),
        'status_code': response.statusCode,
      },
    );
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    getIt<ErrorHandler>().addBreadcrumb(
      message: 'HTTP Error: ${err.type}',
      category: 'http',
      data: {
        'url': err.requestOptions.uri.toString(),
        'error': err.message,
        'status_code': err.response?.statusCode,
      },
    );
    handler.next(err);
  }
}

/// Interceptor for handling API errors
class _ErrorInterceptor extends Interceptor {
  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    getIt<ErrorHandler>().handleApiError(
      err,
      endpoint: err.requestOptions.path,
      method: err.requestOptions.method,
    );
    handler.next(err);
  }
}
