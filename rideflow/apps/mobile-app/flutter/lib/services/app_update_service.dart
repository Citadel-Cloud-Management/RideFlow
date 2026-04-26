import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:in_app_update/in_app_update.dart';
import 'package:injectable/injectable.dart';
import 'package:logger/logger.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:url_launcher/url_launcher.dart';

/// Information about an available update
class AppUpdateInfo {
  final String currentVersion;
  final String latestVersion;
  final bool isUpdateAvailable;
  final bool isUpdateRequired;
  final String? releaseNotes;
  final String? updateUrl;
  final int? minimumBuildNumber;

  AppUpdateInfo({
    required this.currentVersion,
    required this.latestVersion,
    required this.isUpdateAvailable,
    required this.isUpdateRequired,
    this.releaseNotes,
    this.updateUrl,
    this.minimumBuildNumber,
  });

  factory AppUpdateInfo.noUpdate(String currentVersion) {
    return AppUpdateInfo(
      currentVersion: currentVersion,
      latestVersion: currentVersion,
      isUpdateAvailable: false,
      isUpdateRequired: false,
    );
  }

  factory AppUpdateInfo.fromJson(Map<String, dynamic> json, String currentVersion, int currentBuildNumber) {
    final latestVersion = json['latestVersion'] as String? ?? currentVersion;
    final minimumVersion = json['minimumVersion'] as String?;
    final minimumBuildNumber = json['minimumBuildNumber'] as int?;

    final isUpdateAvailable = _compareVersions(currentVersion, latestVersion) < 0;
    final isUpdateRequired = minimumBuildNumber != null && currentBuildNumber < minimumBuildNumber;

    return AppUpdateInfo(
      currentVersion: currentVersion,
      latestVersion: latestVersion,
      isUpdateAvailable: isUpdateAvailable,
      isUpdateRequired: isUpdateRequired,
      releaseNotes: json['releaseNotes'] as String?,
      updateUrl: json['updateUrl'] as String?,
      minimumBuildNumber: minimumBuildNumber,
    );
  }

  /// Compare two version strings (e.g., "1.2.3")
  static int _compareVersions(String v1, String v2) {
    final parts1 = v1.split('.').map((e) => int.tryParse(e) ?? 0).toList();
    final parts2 = v2.split('.').map((e) => int.tryParse(e) ?? 0).toList();

    // Pad shorter version with zeros
    while (parts1.length < parts2.length) {
      parts1.add(0);
    }
    while (parts2.length < parts1.length) {
      parts2.add(0);
    }

    for (int i = 0; i < parts1.length; i++) {
      if (parts1[i] < parts2[i]) return -1;
      if (parts1[i] > parts2[i]) return 1;
    }
    return 0;
  }
}

/// Service for checking and prompting app updates
@lazySingleton
class AppUpdateService {
  final Dio _dio;
  final Logger _logger = Logger();

  static const String _updateCheckEndpoint = '/api/app/version';
  static const Duration _checkCooldown = Duration(hours: 6);

  DateTime? _lastCheckTime;
  AppUpdateInfo? _cachedUpdateInfo;

  AppUpdateService(this._dio);

  /// Check for available updates
  Future<AppUpdateInfo?> checkForUpdate({bool forceCheck = false}) async {
    // Return cached result if within cooldown period
    if (!forceCheck && _lastCheckTime != null && _cachedUpdateInfo != null) {
      final elapsed = DateTime.now().difference(_lastCheckTime!);
      if (elapsed < _checkCooldown) {
        return _cachedUpdateInfo;
      }
    }

    try {
      final packageInfo = await PackageInfo.fromPlatform();
      final currentVersion = packageInfo.version;
      final currentBuildNumber = int.tryParse(packageInfo.buildNumber) ?? 0;

      // Try platform-specific update check first (Android)
      if (Platform.isAndroid) {
        final androidUpdateInfo = await _checkAndroidUpdate(currentVersion, currentBuildNumber);
        if (androidUpdateInfo != null) {
          _cachedUpdateInfo = androidUpdateInfo;
          _lastCheckTime = DateTime.now();
          return androidUpdateInfo;
        }
      }

      // Fall back to API check
      final apiUpdateInfo = await _checkUpdateFromApi(currentVersion, currentBuildNumber);
      _cachedUpdateInfo = apiUpdateInfo;
      _lastCheckTime = DateTime.now();
      return apiUpdateInfo;
    } catch (e, stackTrace) {
      _logger.e('Error checking for updates', error: e, stackTrace: stackTrace);
      return null;
    }
  }

  /// Check for updates using Android In-App Update API
  Future<AppUpdateInfo?> _checkAndroidUpdate(String currentVersion, int currentBuildNumber) async {
    try {
      final updateInfo = await InAppUpdate.checkForUpdate();

      if (updateInfo.updateAvailability == UpdateAvailability.updateAvailable) {
        return AppUpdateInfo(
          currentVersion: currentVersion,
          latestVersion: 'Latest', // Play Store doesn't provide version string
          isUpdateAvailable: true,
          isUpdateRequired: updateInfo.updatePriority >= 4, // Priority 4-5 = required
          releaseNotes: null,
          updateUrl: null,
        );
      }
      return null;
    } on Exception catch (e) {
      _logger.w('Android In-App Update check failed', error: e);
      return null;
    }
  }

  /// Check for updates from backend API
  Future<AppUpdateInfo?> _checkUpdateFromApi(String currentVersion, int currentBuildNumber) async {
    try {
      final response = await _dio.get(
        _updateCheckEndpoint,
        queryParameters: {
          'platform': Platform.isIOS ? 'ios' : 'android',
          'currentVersion': currentVersion,
          'buildNumber': currentBuildNumber,
        },
      );

      if (response.statusCode == 200) {
        return AppUpdateInfo.fromJson(
          response.data as Map<String, dynamic>,
          currentVersion,
          currentBuildNumber,
        );
      }
      return AppUpdateInfo.noUpdate(currentVersion);
    } catch (e) {
      _logger.w('API update check failed', error: e);
      return AppUpdateInfo.noUpdate(currentVersion);
    }
  }

  /// Perform an immediate update (Android only)
  Future<bool> performImmediateUpdate() async {
    if (!Platform.isAndroid) {
      _logger.w('Immediate update is only available on Android');
      return false;
    }

    try {
      final result = await InAppUpdate.performImmediateUpdate();
      return result == AppUpdateResult.success;
    } catch (e) {
      _logger.e('Immediate update failed', error: e);
      return false;
    }
  }

  /// Start a flexible update (Android only)
  Future<bool> startFlexibleUpdate() async {
    if (!Platform.isAndroid) {
      _logger.w('Flexible update is only available on Android');
      return false;
    }

    try {
      final result = await InAppUpdate.startFlexibleUpdate();
      return result == AppUpdateResult.success;
    } catch (e) {
      _logger.e('Flexible update failed', error: e);
      return false;
    }
  }

  /// Complete a flexible update (Android only)
  Future<void> completeFlexibleUpdate() async {
    if (!Platform.isAndroid) return;

    try {
      await InAppUpdate.completeFlexibleUpdate();
    } catch (e) {
      _logger.e('Complete flexible update failed', error: e);
    }
  }

  /// Open app store page for update
  Future<bool> openAppStore() async {
    final storeUrl = Platform.isIOS
        ? 'https://apps.apple.com/app/rideflow/id123456789' // Replace with actual App Store ID
        : 'https://play.google.com/store/apps/details?id=com.rideflow.app';

    try {
      final uri = Uri.parse(storeUrl);
      if (await canLaunchUrl(uri)) {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
        return true;
      }
      return false;
    } catch (e) {
      _logger.e('Error opening app store', error: e);
      return false;
    }
  }

  /// Show update dialog
  void showUpdateDialog(BuildContext context, AppUpdateInfo updateInfo) {
    showDialog(
      context: context,
      barrierDismissible: !updateInfo.isUpdateRequired,
      builder: (context) => UpdateDialog(
        updateInfo: updateInfo,
        onUpdate: () async {
          Navigator.of(context).pop();
          if (Platform.isAndroid && updateInfo.isUpdateRequired) {
            await performImmediateUpdate();
          } else if (Platform.isAndroid) {
            await startFlexibleUpdate();
          } else {
            await openAppStore();
          }
        },
        onLater: updateInfo.isUpdateRequired
            ? null
            : () => Navigator.of(context).pop(),
      ),
    );
  }
}

/// Update dialog widget
class UpdateDialog extends StatelessWidget {
  final AppUpdateInfo updateInfo;
  final VoidCallback onUpdate;
  final VoidCallback? onLater;

  const UpdateDialog({
    super.key,
    required this.updateInfo,
    required this.onUpdate,
    this.onLater,
  });

  @override
  Widget build(BuildContext context) {
    return WillPopScope(
      onWillPop: () async => !updateInfo.isUpdateRequired,
      child: AlertDialog(
        title: Text(
          updateInfo.isUpdateRequired ? 'Update Required' : 'Update Available',
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              updateInfo.isUpdateRequired
                  ? 'A new version of RideFlow is required to continue using the app.'
                  : 'A new version of RideFlow is available. Would you like to update?',
            ),
            const SizedBox(height: 16),
            _buildVersionInfo(),
            if (updateInfo.releaseNotes != null) ...[
              const SizedBox(height: 16),
              const Text(
                "What's new:",
                style: TextStyle(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 8),
              Text(
                updateInfo.releaseNotes!,
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ],
          ],
        ),
        actions: [
          if (onLater != null)
            TextButton(
              onPressed: onLater,
              child: const Text('Later'),
            ),
          ElevatedButton(
            onPressed: onUpdate,
            child: const Text('Update Now'),
          ),
        ],
      ),
    );
  }

  Widget _buildVersionInfo() {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.grey.shade100,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Current',
                style: TextStyle(
                  fontSize: 12,
                  color: Colors.grey,
                ),
              ),
              Text(
                'v${updateInfo.currentVersion}',
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
            ],
          ),
          const Icon(Icons.arrow_forward, color: Colors.grey),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              const Text(
                'Latest',
                style: TextStyle(
                  fontSize: 12,
                  color: Colors.grey,
                ),
              ),
              Text(
                'v${updateInfo.latestVersion}',
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  color: Colors.green,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
