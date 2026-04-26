import 'dart:async';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:injectable/injectable.dart';
import 'package:logger/logger.dart';
import 'package:rxdart/rxdart.dart';

/// Represents the authentication state
enum AuthState {
  unknown,
  authenticated,
  unauthenticated,
}

/// Represents auth tokens
class AuthTokens {
  final String accessToken;
  final String refreshToken;
  final DateTime? expiresAt;

  AuthTokens({
    required this.accessToken,
    required this.refreshToken,
    this.expiresAt,
  });

  bool get isExpired {
    if (expiresAt == null) return false;
    return DateTime.now().isAfter(expiresAt!);
  }

  /// Check if token is about to expire (within 5 minutes)
  bool get isAboutToExpire {
    if (expiresAt == null) return false;
    return DateTime.now().isAfter(expiresAt!.subtract(const Duration(minutes: 5)));
  }
}

/// Service for managing authentication state and tokens
/// Uses secure storage to persist tokens across app restarts
@lazySingleton
class AuthService {
  final FlutterSecureStorage _secureStorage = const FlutterSecureStorage(
    aOptions: AndroidOptions(
      encryptedSharedPreferences: true,
    ),
    iOptions: IOSOptions(
      accessibility: KeychainAccessibility.first_unlock_this_device,
    ),
  );
  final Logger _logger = Logger();

  // Secure storage keys
  static const String _accessTokenKey = 'auth_access_token';
  static const String _refreshTokenKey = 'auth_refresh_token';
  static const String _tokenExpiryKey = 'auth_token_expiry';
  static const String _userIdKey = 'auth_user_id';

  // Auth state stream
  final BehaviorSubject<AuthState> _authStateController =
      BehaviorSubject<AuthState>.seeded(AuthState.unknown);

  /// Stream of authentication state changes
  Stream<AuthState> get authStateStream => _authStateController.stream;

  /// Current authentication state
  AuthState get currentAuthState => _authStateController.value;

  /// Whether the user is currently authenticated
  bool get isAuthenticated => _authStateController.value == AuthState.authenticated;

  /// Initialize the auth service and check for existing tokens
  Future<void> initialize() async {
    try {
      final token = await getAccessToken();
      if (token != null && token.isNotEmpty) {
        _authStateController.add(AuthState.authenticated);
        _logger.i('Auth service initialized - user authenticated');
      } else {
        _authStateController.add(AuthState.unauthenticated);
        _logger.i('Auth service initialized - user not authenticated');
      }
    } catch (e) {
      _logger.e('Error initializing auth service', error: e);
      _authStateController.add(AuthState.unauthenticated);
    }
  }

  /// Get the current access token from secure storage
  Future<String?> getAccessToken() async {
    try {
      final token = await _secureStorage.read(key: _accessTokenKey);
      if (token == null || token.isEmpty) {
        return null;
      }

      // Check if token is expired
      final expiryStr = await _secureStorage.read(key: _tokenExpiryKey);
      if (expiryStr != null) {
        final expiry = DateTime.tryParse(expiryStr);
        if (expiry != null && DateTime.now().isAfter(expiry)) {
          _logger.w('Access token has expired');
          // Token expired - could trigger refresh here
          return null;
        }
      }

      return token;
    } catch (e) {
      _logger.e('Error reading access token', error: e);
      return null;
    }
  }

  /// Get the refresh token from secure storage
  Future<String?> getRefreshToken() async {
    try {
      return await _secureStorage.read(key: _refreshTokenKey);
    } catch (e) {
      _logger.e('Error reading refresh token', error: e);
      return null;
    }
  }

  /// Get complete auth tokens
  Future<AuthTokens?> getTokens() async {
    try {
      final accessToken = await _secureStorage.read(key: _accessTokenKey);
      final refreshToken = await _secureStorage.read(key: _refreshTokenKey);

      if (accessToken == null || refreshToken == null) {
        return null;
      }

      DateTime? expiresAt;
      final expiryStr = await _secureStorage.read(key: _tokenExpiryKey);
      if (expiryStr != null) {
        expiresAt = DateTime.tryParse(expiryStr);
      }

      return AuthTokens(
        accessToken: accessToken,
        refreshToken: refreshToken,
        expiresAt: expiresAt,
      );
    } catch (e) {
      _logger.e('Error reading auth tokens', error: e);
      return null;
    }
  }

  /// Store auth tokens securely
  Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
    int? expiresIn,
    String? userId,
  }) async {
    try {
      await _secureStorage.write(key: _accessTokenKey, value: accessToken);
      await _secureStorage.write(key: _refreshTokenKey, value: refreshToken);

      // Store expiry time if provided
      if (expiresIn != null) {
        final expiresAt = DateTime.now().add(Duration(seconds: expiresIn));
        await _secureStorage.write(
          key: _tokenExpiryKey,
          value: expiresAt.toIso8601String(),
        );
      }

      // Store user ID if provided
      if (userId != null) {
        await _secureStorage.write(key: _userIdKey, value: userId);
      }

      _authStateController.add(AuthState.authenticated);
      _logger.i('Auth tokens saved successfully');
    } catch (e) {
      _logger.e('Error saving auth tokens', error: e);
      rethrow;
    }
  }

  /// Update only the access token (after refresh)
  Future<void> updateAccessToken({
    required String accessToken,
    int? expiresIn,
  }) async {
    try {
      await _secureStorage.write(key: _accessTokenKey, value: accessToken);

      if (expiresIn != null) {
        final expiresAt = DateTime.now().add(Duration(seconds: expiresIn));
        await _secureStorage.write(
          key: _tokenExpiryKey,
          value: expiresAt.toIso8601String(),
        );
      }

      _logger.i('Access token updated');
    } catch (e) {
      _logger.e('Error updating access token', error: e);
      rethrow;
    }
  }

  /// Get the current user ID
  Future<String?> getUserId() async {
    try {
      return await _secureStorage.read(key: _userIdKey);
    } catch (e) {
      _logger.e('Error reading user ID', error: e);
      return null;
    }
  }

  /// Clear all auth data (logout)
  Future<void> clearTokens() async {
    try {
      await _secureStorage.delete(key: _accessTokenKey);
      await _secureStorage.delete(key: _refreshTokenKey);
      await _secureStorage.delete(key: _tokenExpiryKey);
      await _secureStorage.delete(key: _userIdKey);

      _authStateController.add(AuthState.unauthenticated);
      _logger.i('Auth tokens cleared - user logged out');
    } catch (e) {
      _logger.e('Error clearing auth tokens', error: e);
      rethrow;
    }
  }

  /// Check if the current token needs refresh
  Future<bool> needsTokenRefresh() async {
    try {
      final expiryStr = await _secureStorage.read(key: _tokenExpiryKey);
      if (expiryStr == null) return false;

      final expiry = DateTime.tryParse(expiryStr);
      if (expiry == null) return false;

      // Refresh if token expires within 5 minutes
      final refreshThreshold = expiry.subtract(const Duration(minutes: 5));
      return DateTime.now().isAfter(refreshThreshold);
    } catch (e) {
      _logger.e('Error checking token refresh need', error: e);
      return false;
    }
  }

  /// Dispose the auth service
  void dispose() {
    _authStateController.close();
  }
}
