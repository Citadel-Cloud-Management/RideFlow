import 'dart:async';

import 'package:injectable/injectable.dart';
import 'package:logger/logger.dart';
import 'package:rxdart/rxdart.dart';

import '../models/sync_queue_item.dart';
import '../network/api_client.dart';
import 'offline_storage_service.dart';

/// Result of a sync operation
enum SyncResult {
  success,
  partialSuccess,
  failed,
  noItemsToSync,
}

/// Status of the sync service
enum SyncStatus {
  idle,
  syncing,
  error,
}

/// Service for synchronizing offline data with the server
@lazySingleton
class SyncService {
  final OfflineStorageService _offlineStorage;
  final ApiClient _apiClient;
  final Logger _logger = Logger();

  static const int _maxRetries = 3;
  static const Duration _retryDelay = Duration(seconds: 5);

  final _syncStatusController = BehaviorSubject<SyncStatus>.seeded(SyncStatus.idle);
  final _syncProgressController = BehaviorSubject<double>.seeded(0.0);
  final _lastSyncController = BehaviorSubject<DateTime?>.seeded(null);

  Timer? _autoSyncTimer;
  bool _isSyncing = false;

  SyncService(this._offlineStorage, this._apiClient);

  /// Stream of sync status updates
  Stream<SyncStatus> get syncStatusStream => _syncStatusController.stream;

  /// Stream of sync progress (0.0 to 1.0)
  Stream<double> get syncProgressStream => _syncProgressController.stream;

  /// Stream of last successful sync time
  Stream<DateTime?> get lastSyncStream => _lastSyncController.stream;

  /// Current sync status
  SyncStatus get currentStatus => _syncStatusController.value;

  /// Number of pending items to sync
  int get pendingCount => _offlineStorage.pendingSyncCount;

  /// Start automatic sync when connection is available
  void startAutoSync({Duration interval = const Duration(minutes: 5)}) {
    _autoSyncTimer?.cancel();
    _autoSyncTimer = Timer.periodic(interval, (_) => syncAll());
    _logger.i('Auto sync started with interval: ${interval.inMinutes} minutes');
  }

  /// Stop automatic sync
  void stopAutoSync() {
    _autoSyncTimer?.cancel();
    _autoSyncTimer = null;
    _logger.i('Auto sync stopped');
  }

  /// Sync all pending operations
  Future<SyncResult> syncAll() async {
    if (_isSyncing) {
      _logger.w('Sync already in progress, skipping');
      return SyncResult.failed;
    }

    _isSyncing = true;
    _syncStatusController.add(SyncStatus.syncing);
    _syncProgressController.add(0.0);

    try {
      final pendingItems = await _offlineStorage.getPendingSyncItems();

      if (pendingItems.isEmpty) {
        _syncStatusController.add(SyncStatus.idle);
        _isSyncing = false;
        return SyncResult.noItemsToSync;
      }

      _logger.i('Starting sync of ${pendingItems.length} items');

      int successCount = 0;
      int failedCount = 0;

      for (int i = 0; i < pendingItems.length; i++) {
        final item = pendingItems[i];
        final progress = (i + 1) / pendingItems.length;
        _syncProgressController.add(progress);

        final success = await _syncItem(item);
        if (success) {
          successCount++;
          await _offlineStorage.removeSyncQueueItem(item.id);
        } else {
          failedCount++;
        }
      }

      _lastSyncController.add(DateTime.now());
      _syncStatusController.add(failedCount > 0 ? SyncStatus.error : SyncStatus.idle);
      _syncProgressController.add(1.0);

      _logger.i('Sync completed: $successCount success, $failedCount failed');

      if (failedCount == 0) {
        return SyncResult.success;
      } else if (successCount > 0) {
        return SyncResult.partialSuccess;
      } else {
        return SyncResult.failed;
      }
    } catch (e, stackTrace) {
      _logger.e('Sync failed with error', error: e, stackTrace: stackTrace);
      _syncStatusController.add(SyncStatus.error);
      return SyncResult.failed;
    } finally {
      _isSyncing = false;
    }
  }

  /// Sync a single item
  Future<bool> _syncItem(SyncQueueItem item) async {
    if (item.retryCount >= _maxRetries) {
      _logger.w('Max retries reached for item: ${item.id}, skipping');
      return false;
    }

    try {
      switch (item.operation) {
        case SyncOperation.createRide:
          await _syncCreateRide(item);
          break;
        case SyncOperation.updateRide:
          await _syncUpdateRide(item);
          break;
        case SyncOperation.cancelRide:
          await _syncCancelRide(item);
          break;
        case SyncOperation.rateRide:
          await _syncRateRide(item);
          break;
        case SyncOperation.updateProfile:
          await _syncUpdateProfile(item);
          break;
        case SyncOperation.addSavedPlace:
          await _syncAddSavedPlace(item);
          break;
        case SyncOperation.deleteSavedPlace:
          await _syncDeleteSavedPlace(item);
          break;
        case SyncOperation.updateLocation:
          await _syncUpdateLocation(item);
          break;
      }
      return true;
    } catch (e) {
      _logger.e('Failed to sync item: ${item.id}', error: e);
      await _offlineStorage.markSyncItemFailed(item.id, error: e.toString());

      // Exponential backoff for retries
      await Future.delayed(_retryDelay * (item.retryCount + 1));
      return false;
    }
  }

  Future<void> _syncCreateRide(SyncQueueItem item) async {
    final response = await _apiClient.createRide(item.data);
    if (response.isSuccess) {
      // Update local cache with server response
      final rideData = response.data!;
      await _offlineStorage.cacheRide(rideData['id'], rideData);
    } else {
      throw Exception(response.error ?? 'Failed to create ride');
    }
  }

  Future<void> _syncUpdateRide(SyncQueueItem item) async {
    final rideId = item.data['rideId'] as String;
    final response = await _apiClient.updateRide(rideId, item.data);
    if (!response.isSuccess) {
      throw Exception(response.error ?? 'Failed to update ride');
    }
  }

  Future<void> _syncCancelRide(SyncQueueItem item) async {
    final rideId = item.data['rideId'] as String;
    final reason = item.data['reason'] as String?;
    final response = await _apiClient.cancelRide(rideId, reason: reason);
    if (!response.isSuccess) {
      throw Exception(response.error ?? 'Failed to cancel ride');
    }
  }

  Future<void> _syncRateRide(SyncQueueItem item) async {
    final rideId = item.data['rideId'] as String;
    final rating = item.data['rating'] as int;
    final review = item.data['review'] as String?;
    final response = await _apiClient.rateRide(rideId, rating, review: review);
    if (!response.isSuccess) {
      throw Exception(response.error ?? 'Failed to rate ride');
    }
  }

  Future<void> _syncUpdateProfile(SyncQueueItem item) async {
    final response = await _apiClient.updateProfile(item.data);
    if (!response.isSuccess) {
      throw Exception(response.error ?? 'Failed to update profile');
    }
  }

  Future<void> _syncAddSavedPlace(SyncQueueItem item) async {
    final response = await _apiClient.addSavedPlace(item.data);
    if (!response.isSuccess) {
      throw Exception(response.error ?? 'Failed to add saved place');
    }
  }

  Future<void> _syncDeleteSavedPlace(SyncQueueItem item) async {
    final placeId = item.data['placeId'] as String;
    final response = await _apiClient.deleteSavedPlace(placeId);
    if (!response.isSuccess) {
      throw Exception(response.error ?? 'Failed to delete saved place');
    }
  }

  Future<void> _syncUpdateLocation(SyncQueueItem item) async {
    // Location updates are best-effort, don't throw on failure
    try {
      await _apiClient.updateLocation(
        item.data['latitude'] as double,
        item.data['longitude'] as double,
      );
    } catch (e) {
      _logger.w('Location update failed, ignoring', error: e);
    }
  }

  /// Queue a ride creation for later sync
  Future<void> queueCreateRide(Map<String, dynamic> rideData) async {
    final item = SyncQueueItem.create(
      operation: SyncOperation.createRide,
      data: rideData,
    );
    await _offlineStorage.addToSyncQueue(item);
  }

  /// Queue a ride rating for later sync
  Future<void> queueRateRide(String rideId, int rating, {String? review}) async {
    final item = SyncQueueItem.create(
      operation: SyncOperation.rateRide,
      data: {
        'rideId': rideId,
        'rating': rating,
        'review': review,
      },
    );
    await _offlineStorage.addToSyncQueue(item);
  }

  /// Queue a profile update for later sync
  Future<void> queueUpdateProfile(Map<String, dynamic> profileData) async {
    final item = SyncQueueItem.create(
      operation: SyncOperation.updateProfile,
      data: profileData,
    );
    await _offlineStorage.addToSyncQueue(item);
  }

  /// Dispose resources
  void dispose() {
    _autoSyncTimer?.cancel();
    _syncStatusController.close();
    _syncProgressController.close();
    _lastSyncController.close();
  }
}
