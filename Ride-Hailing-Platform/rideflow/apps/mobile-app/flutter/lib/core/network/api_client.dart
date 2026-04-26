import 'package:dio/dio.dart';

/// API response wrapper
class ApiResponse<T> {
  final bool isSuccess;
  final T? data;
  final String? error;
  final int? statusCode;

  ApiResponse({
    required this.isSuccess,
    this.data,
    this.error,
    this.statusCode,
  });

  factory ApiResponse.success(T data, {int? statusCode}) {
    return ApiResponse(
      isSuccess: true,
      data: data,
      statusCode: statusCode,
    );
  }

  factory ApiResponse.failure(String error, {int? statusCode}) {
    return ApiResponse(
      isSuccess: false,
      error: error,
      statusCode: statusCode,
    );
  }
}

/// API client for backend communication
class ApiClient {
  final Dio _dio;

  ApiClient(this._dio);

  // ==========================================
  // RIDE ENDPOINTS
  // ==========================================

  Future<ApiResponse<Map<String, dynamic>>> createRide(
    Map<String, dynamic> rideData,
  ) async {
    try {
      final response = await _dio.post('/rides', data: rideData);
      return ApiResponse.success(
        response.data as Map<String, dynamic>,
        statusCode: response.statusCode,
      );
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to create ride',
        statusCode: e.response?.statusCode,
      );
    }
  }

  Future<ApiResponse<Map<String, dynamic>>> getRide(String rideId) async {
    try {
      final response = await _dio.get('/rides/$rideId');
      return ApiResponse.success(
        response.data as Map<String, dynamic>,
        statusCode: response.statusCode,
      );
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to get ride',
        statusCode: e.response?.statusCode,
      );
    }
  }

  Future<ApiResponse<Map<String, dynamic>>> updateRide(
    String rideId,
    Map<String, dynamic> data,
  ) async {
    try {
      final response = await _dio.patch('/rides/$rideId', data: data);
      return ApiResponse.success(
        response.data as Map<String, dynamic>,
        statusCode: response.statusCode,
      );
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to update ride',
        statusCode: e.response?.statusCode,
      );
    }
  }

  Future<ApiResponse<void>> cancelRide(String rideId, {String? reason}) async {
    try {
      await _dio.post('/rides/$rideId/cancel', data: {'reason': reason});
      return ApiResponse.success(null);
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to cancel ride',
        statusCode: e.response?.statusCode,
      );
    }
  }

  Future<ApiResponse<void>> rateRide(
    String rideId,
    int rating, {
    String? review,
  }) async {
    try {
      await _dio.post('/rides/$rideId/rate', data: {
        'rating': rating,
        'review': review,
      });
      return ApiResponse.success(null);
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to rate ride',
        statusCode: e.response?.statusCode,
      );
    }
  }

  Future<ApiResponse<List<Map<String, dynamic>>>> getRideHistory({
    int page = 1,
    int limit = 20,
  }) async {
    try {
      final response = await _dio.get('/rides', queryParameters: {
        'page': page,
        'limit': limit,
      });
      final data = response.data['data'] as List;
      return ApiResponse.success(
        data.cast<Map<String, dynamic>>(),
        statusCode: response.statusCode,
      );
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to get ride history',
        statusCode: e.response?.statusCode,
      );
    }
  }

  // ==========================================
  // USER ENDPOINTS
  // ==========================================

  Future<ApiResponse<Map<String, dynamic>>> getProfile() async {
    try {
      final response = await _dio.get('/users/me');
      return ApiResponse.success(
        response.data as Map<String, dynamic>,
        statusCode: response.statusCode,
      );
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to get profile',
        statusCode: e.response?.statusCode,
      );
    }
  }

  Future<ApiResponse<Map<String, dynamic>>> updateProfile(
    Map<String, dynamic> data,
  ) async {
    try {
      final response = await _dio.patch('/users/me', data: data);
      return ApiResponse.success(
        response.data as Map<String, dynamic>,
        statusCode: response.statusCode,
      );
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to update profile',
        statusCode: e.response?.statusCode,
      );
    }
  }

  // ==========================================
  // SAVED PLACES ENDPOINTS
  // ==========================================

  Future<ApiResponse<List<Map<String, dynamic>>>> getSavedPlaces() async {
    try {
      final response = await _dio.get('/users/me/places');
      final data = response.data['data'] as List;
      return ApiResponse.success(
        data.cast<Map<String, dynamic>>(),
        statusCode: response.statusCode,
      );
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to get saved places',
        statusCode: e.response?.statusCode,
      );
    }
  }

  Future<ApiResponse<Map<String, dynamic>>> addSavedPlace(
    Map<String, dynamic> data,
  ) async {
    try {
      final response = await _dio.post('/users/me/places', data: data);
      return ApiResponse.success(
        response.data as Map<String, dynamic>,
        statusCode: response.statusCode,
      );
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to add saved place',
        statusCode: e.response?.statusCode,
      );
    }
  }

  Future<ApiResponse<void>> deleteSavedPlace(String placeId) async {
    try {
      await _dio.delete('/users/me/places/$placeId');
      return ApiResponse.success(null);
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to delete saved place',
        statusCode: e.response?.statusCode,
      );
    }
  }

  // ==========================================
  // LOCATION ENDPOINTS
  // ==========================================

  Future<ApiResponse<void>> updateLocation(double lat, double lng) async {
    try {
      await _dio.post('/location', data: {
        'latitude': lat,
        'longitude': lng,
        'timestamp': DateTime.now().toIso8601String(),
      });
      return ApiResponse.success(null);
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to update location',
        statusCode: e.response?.statusCode,
      );
    }
  }

  // ==========================================
  // PAYMENT ENDPOINTS
  // ==========================================

  Future<ApiResponse<List<Map<String, dynamic>>>> getPaymentMethods() async {
    try {
      final response = await _dio.get('/payments/methods');
      final data = response.data['data'] as List;
      return ApiResponse.success(
        data.cast<Map<String, dynamic>>(),
        statusCode: response.statusCode,
      );
    } on DioException catch (e) {
      return ApiResponse.failure(
        e.message ?? 'Failed to get payment methods',
        statusCode: e.response?.statusCode,
      );
    }
  }
}
