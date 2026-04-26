import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:injectable/injectable.dart';
import 'package:local_auth/local_auth.dart';
import 'package:local_auth/error_codes.dart' as auth_error;
import 'package:logger/logger.dart';

/// Available biometric types
enum BiometricType {
  fingerprint,
  faceId,
  iris,
  unknown,
}

/// Result of a biometric authentication attempt
class BiometricAuthResult {
  final bool isSuccess;
  final BiometricAuthError? error;
  final String? errorMessage;

  BiometricAuthResult._({
    required this.isSuccess,
    this.error,
    this.errorMessage,
  });

  factory BiometricAuthResult.success() {
    return BiometricAuthResult._(isSuccess: true);
  }

  factory BiometricAuthResult.failure(BiometricAuthError error, [String? message]) {
    return BiometricAuthResult._(
      isSuccess: false,
      error: error,
      errorMessage: message,
    );
  }
}

/// Types of biometric authentication errors
enum BiometricAuthError {
  notAvailable,
  notEnrolled,
  lockedOut,
  permanentlyLockedOut,
  cancelled,
  failed,
  platformError,
  unknown,
}

/// Service for biometric authentication (fingerprint, face ID)
@lazySingleton
class BiometricService {
  final LocalAuthentication _localAuth = LocalAuthentication();
  final FlutterSecureStorage _secureStorage = const FlutterSecureStorage();
  final Logger _logger = Logger();

  static const String _biometricEnabledKey = 'biometric_enabled';
  static const String _biometricTokenKey = 'biometric_token';

  /// Check if biometric authentication is available on the device
  Future<bool> isAvailable() async {
    try {
      // Check if device supports biometrics
      final canCheckBiometrics = await _localAuth.canCheckBiometrics;
      final isDeviceSupported = await _localAuth.isDeviceSupported();

      return canCheckBiometrics && isDeviceSupported;
    } on PlatformException catch (e) {
      _logger.e('Error checking biometric availability', error: e);
      return false;
    }
  }

  /// Get available biometric types on the device
  Future<List<BiometricType>> getAvailableBiometrics() async {
    try {
      final availableBiometrics = await _localAuth.getAvailableBiometrics();

      return availableBiometrics.map((biometric) {
        switch (biometric) {
          case BiometricAuthType.fingerprint:
            return BiometricType.fingerprint;
          case BiometricAuthType.face:
            return BiometricType.faceId;
          case BiometricAuthType.iris:
            return BiometricType.iris;
          default:
            return BiometricType.unknown;
        }
      }).toList();
    } on PlatformException catch (e) {
      _logger.e('Error getting available biometrics', error: e);
      return [];
    }
  }

  /// Check if biometric login is enabled for the current user
  Future<bool> isBiometricLoginEnabled() async {
    try {
      final enabled = await _secureStorage.read(key: _biometricEnabledKey);
      return enabled == 'true';
    } catch (e) {
      _logger.e('Error reading biometric enabled status', error: e);
      return false;
    }
  }

  /// Enable biometric login for the current user
  Future<bool> enableBiometricLogin(String authToken) async {
    try {
      // First verify the user can authenticate with biometrics
      final authResult = await authenticate(
        reason: 'Verify your identity to enable biometric login',
      );

      if (!authResult.isSuccess) {
        return false;
      }

      // Store the auth token securely
      await _secureStorage.write(key: _biometricTokenKey, value: authToken);
      await _secureStorage.write(key: _biometricEnabledKey, value: 'true');

      _logger.i('Biometric login enabled');
      return true;
    } catch (e) {
      _logger.e('Error enabling biometric login', error: e);
      return false;
    }
  }

  /// Disable biometric login
  Future<void> disableBiometricLogin() async {
    try {
      await _secureStorage.delete(key: _biometricTokenKey);
      await _secureStorage.delete(key: _biometricEnabledKey);
      _logger.i('Biometric login disabled');
    } catch (e) {
      _logger.e('Error disabling biometric login', error: e);
    }
  }

  /// Authenticate using biometrics
  Future<BiometricAuthResult> authenticate({
    String reason = 'Authenticate to continue',
    bool biometricOnly = false,
  }) async {
    try {
      final authenticated = await _localAuth.authenticate(
        localizedReason: reason,
        options: AuthenticationOptions(
          stickyAuth: true,
          biometricOnly: biometricOnly,
          useErrorDialogs: true,
          sensitiveTransaction: true,
        ),
      );

      if (authenticated) {
        _logger.i('Biometric authentication successful');
        return BiometricAuthResult.success();
      } else {
        return BiometricAuthResult.failure(
          BiometricAuthError.failed,
          'Authentication failed',
        );
      }
    } on PlatformException catch (e) {
      _logger.e('Biometric authentication error', error: e);
      return _handlePlatformException(e);
    } catch (e) {
      _logger.e('Unexpected biometric authentication error', error: e);
      return BiometricAuthResult.failure(
        BiometricAuthError.unknown,
        e.toString(),
      );
    }
  }

  /// Authenticate and retrieve stored auth token
  Future<String?> authenticateAndGetToken() async {
    // Check if biometric login is enabled
    final isEnabled = await isBiometricLoginEnabled();
    if (!isEnabled) {
      _logger.w('Biometric login is not enabled');
      return null;
    }

    // Authenticate
    final result = await authenticate(
      reason: 'Sign in with biometrics',
      biometricOnly: true,
    );

    if (!result.isSuccess) {
      return null;
    }

    // Retrieve and return the stored token
    try {
      return await _secureStorage.read(key: _biometricTokenKey);
    } catch (e) {
      _logger.e('Error reading biometric token', error: e);
      return null;
    }
  }

  /// Handle platform-specific exceptions
  BiometricAuthResult _handlePlatformException(PlatformException e) {
    switch (e.code) {
      case auth_error.notAvailable:
        return BiometricAuthResult.failure(
          BiometricAuthError.notAvailable,
          'Biometric authentication is not available on this device',
        );

      case auth_error.notEnrolled:
        return BiometricAuthResult.failure(
          BiometricAuthError.notEnrolled,
          'No biometrics are enrolled on this device',
        );

      case auth_error.lockedOut:
        return BiometricAuthResult.failure(
          BiometricAuthError.lockedOut,
          'Too many failed attempts. Try again later.',
        );

      case auth_error.permanentlyLockedOut:
        return BiometricAuthResult.failure(
          BiometricAuthError.permanentlyLockedOut,
          'Biometrics permanently locked. Use device passcode.',
        );

      case auth_error.passcodeNotSet:
        return BiometricAuthResult.failure(
          BiometricAuthError.notAvailable,
          'Device passcode is not set',
        );

      case auth_error.otherOperatingSystem:
        return BiometricAuthResult.failure(
          BiometricAuthError.platformError,
          'Unsupported operating system',
        );

      default:
        return BiometricAuthResult.failure(
          BiometricAuthError.unknown,
          e.message ?? 'Unknown error occurred',
        );
    }
  }

  /// Get a user-friendly name for the available biometric type
  Future<String> getBiometricTypeName() async {
    final biometrics = await getAvailableBiometrics();

    if (biometrics.isEmpty) {
      return 'Biometrics';
    }

    if (Platform.isIOS) {
      if (biometrics.contains(BiometricType.faceId)) {
        return 'Face ID';
      } else if (biometrics.contains(BiometricType.fingerprint)) {
        return 'Touch ID';
      }
    } else if (Platform.isAndroid) {
      if (biometrics.contains(BiometricType.fingerprint)) {
        return 'Fingerprint';
      } else if (biometrics.contains(BiometricType.faceId)) {
        return 'Face Unlock';
      }
    }

    return 'Biometrics';
  }

  /// Stop any ongoing authentication
  Future<bool> stopAuthentication() async {
    try {
      return await _localAuth.stopAuthentication();
    } catch (e) {
      _logger.e('Error stopping authentication', error: e);
      return false;
    }
  }

  /// Clear all stored biometric data
  Future<void> clearBiometricData() async {
    try {
      await _secureStorage.deleteAll();
      _logger.i('Biometric data cleared');
    } catch (e) {
      _logger.e('Error clearing biometric data', error: e);
    }
  }
}
