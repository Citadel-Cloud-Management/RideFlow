import 'dart:async';
import 'dart:convert';

import 'package:hive_flutter/hive_flutter.dart';
import 'package:injectable/injectable.dart';
import 'package:logger/logger.dart';
import 'package:synchronized/synchronized.dart';

import '../models/cached_data.dart';
import '../models/sync_queue_item.dart';

/// Service for managing offline data storage and caching
@lazySingleton
class OfflineStorageService {
  static const String _ridesBoxName = 'rides_cache';
  static const String _userDataBoxName = 'user_data_cache';
  static const String _syncQueueBoxName = 'sync_queue';
  static const String _metadataBoxName = 'cache_metadata';

  final Logger _logger = Logger();
  final Lock _lock = Lock();

  Box<String>? _ridesBox;
  Box<String>? _userDataBox;
  Box<String>? _syncQueueBox;
  Box<String>? _metadataBox;

  bool _isInitialized = false;

  /// Initialize all Hive boxes for offline storage
  Future<void> initialize() async {
    if (_isInitialized) return;

    try {
      _ridesBox = await Hive.openBox<String>(_ridesBoxName);
      _userDataBox = await Hive.openBox<String>(_userDataBoxName);
      _syncQueueBox = await Hive.openBox<String>(_syncQueueBoxName);
      _metadataBox = await Hive.openBox<String>(_metadataBoxName);

      _isInitialized = true;
      _logger.i('Offline storage initialized successfully');
    } catch (e, stackTrace) {
      _logger.e('Failed to initialize offline storage', error: e, stackTrace: stackTrace);
      rethrow;
    }
  }

  // ==========================================
  // RIDE DATA CACHING
  // ==========================================

  /// Cache ride data for offline access
  Future<void> cacheRide(String rideId, Map<String, dynamic> rideData) async {
    await _lock.synchronized(() async {
      final cachedData = CachedData(
        data: rideData,
        cachedAt: DateTime.now(),
        expiresAt: DateTime.now().add(const Duration(days: 7)),
      );
      await _ridesBox?.put(rideId, jsonEncode(cachedData.toJson()));
      _logger.d('Cached ride: $rideId');
    });
  }

  /// Cache multiple rides at once
  Future<void> cacheRides(List<Map<String, dynamic>> rides) async {
    await _lock.synchronized(() async {
      final entries = <String, String>{};
      for (final ride in rides) {
        final rideId = ride['id'] as String?;
        if (rideId != null) {
          final cachedData = CachedData(
            data: ride,
            cachedAt: DateTime.now(),
            expiresAt: DateTime.now().add(const Duration(days: 7)),
          );
          entries[rideId] = jsonEncode(cachedData.toJson());
        }
      }
      await _ridesBox?.putAll(entries);
      _logger.d('Cached ${entries.length} rides');
    });
  }

  /// Get cached ride by ID
  Future<Map<String, dynamic>?> getCachedRide(String rideId) async {
    final cachedJson = _ridesBox?.get(rideId);
    if (cachedJson == null) return null;

    try {
      final cachedData = CachedData.fromJson(jsonDecode(cachedJson));
      if (cachedData.isExpired) {
        await _ridesBox?.delete(rideId);
        return null;
      }
      return cachedData.data;
    } catch (e) {
      _logger.e('Error parsing cached ride', error: e);
      return null;
    }
  }

  /// Get all cached rides
  Future<List<Map<String, dynamic>>> getAllCachedRides() async {
    final rides = <Map<String, dynamic>>[];
    final expiredKeys = <String>[];

    for (final key in _ridesBox?.keys ?? []) {
      final cachedJson = _ridesBox?.get(key);
      if (cachedJson != null) {
        try {
          final cachedData = CachedData.fromJson(jsonDecode(cachedJson));
          if (cachedData.isExpired) {
            expiredKeys.add(key as String);
          } else {
            rides.add(cachedData.data);
          }
        } catch (e) {
          _logger.e('Error parsing cached ride for key: $key', error: e);
        }
      }
    }

    // Clean up expired entries
    if (expiredKeys.isNotEmpty) {
      await _ridesBox?.deleteAll(expiredKeys);
    }

    return rides;
  }

  // ==========================================
  // USER DATA CACHING
  // ==========================================

  /// Cache user profile data
  Future<void> cacheUserData(String userId, Map<String, dynamic> userData) async {
    await _lock.synchronized(() async {
      final cachedData = CachedData(
        data: userData,
        cachedAt: DateTime.now(),
        expiresAt: DateTime.now().add(const Duration(hours: 24)),
      );
      await _userDataBox?.put('user_$userId', jsonEncode(cachedData.toJson()));
      _logger.d('Cached user data for: $userId');
    });
  }

  /// Get cached user data
  Future<Map<String, dynamic>?> getCachedUserData(String userId) async {
    final cachedJson = _userDataBox?.get('user_$userId');
    if (cachedJson == null) return null;

    try {
      final cachedData = CachedData.fromJson(jsonDecode(cachedJson));
      if (cachedData.isExpired) {
        await _userDataBox?.delete('user_$userId');
        return null;
      }
      return cachedData.data;
    } catch (e) {
      _logger.e('Error parsing cached user data', error: e);
      return null;
    }
  }

  /// Cache saved places
  Future<void> cacheSavedPlaces(String userId, List<Map<String, dynamic>> places) async {
    await _lock.synchronized(() async {
      final cachedData = CachedData(
        data: {'places': places},
        cachedAt: DateTime.now(),
        expiresAt: DateTime.now().add(const Duration(days: 7)),
      );
      await _userDataBox?.put('places_$userId', jsonEncode(cachedData.toJson()));
    });
  }

  /// Get cached saved places
  Future<List<Map<String, dynamic>>?> getCachedSavedPlaces(String userId) async {
    final cachedJson = _userDataBox?.get('places_$userId');
    if (cachedJson == null) return null;

    try {
      final cachedData = CachedData.fromJson(jsonDecode(cachedJson));
      if (cachedData.isExpired) {
        await _userDataBox?.delete('places_$userId');
        return null;
      }
      final places = cachedData.data['places'] as List?;
      return places?.cast<Map<String, dynamic>>();
    } catch (e) {
      _logger.e('Error parsing cached places', error: e);
      return null;
    }
  }

  /// Cache payment methods
  Future<void> cachePaymentMethods(String userId, List<Map<String, dynamic>> methods) async {
    await _lock.synchronized(() async {
      final cachedData = CachedData(
        data: {'methods': methods},
        cachedAt: DateTime.now(),
        expiresAt: DateTime.now().add(const Duration(days: 1)),
      );
      await _userDataBox?.put('payments_$userId', jsonEncode(cachedData.toJson()));
    });
  }

  /// Get cached payment methods
  Future<List<Map<String, dynamic>>?> getCachedPaymentMethods(String userId) async {
    final cachedJson = _userDataBox?.get('payments_$userId');
    if (cachedJson == null) return null;

    try {
      final cachedData = CachedData.fromJson(jsonDecode(cachedJson));
      if (cachedData.isExpired) {
        await _userDataBox?.delete('payments_$userId');
        return null;
      }
      final methods = cachedData.data['methods'] as List?;
      return methods?.cast<Map<String, dynamic>>();
    } catch (e) {
      _logger.e('Error parsing cached payment methods', error: e);
      return null;
    }
  }

  // ==========================================
  // SYNC QUEUE MANAGEMENT
  // ==========================================

  /// Add an operation to the sync queue for later execution
  Future<void> addToSyncQueue(SyncQueueItem item) async {
    await _lock.synchronized(() async {
      await _syncQueueBox?.put(item.id, jsonEncode(item.toJson()));
      _logger.d('Added to sync queue: ${item.operation}');
    });
  }

  /// Get all pending sync operations
  Future<List<SyncQueueItem>> getPendingSyncItems() async {
    final items = <SyncQueueItem>[];

    for (final key in _syncQueueBox?.keys ?? []) {
      final itemJson = _syncQueueBox?.get(key);
      if (itemJson != null) {
        try {
          items.add(SyncQueueItem.fromJson(jsonDecode(itemJson)));
        } catch (e) {
          _logger.e('Error parsing sync queue item: $key', error: e);
        }
      }
    }

    // Sort by creation time (oldest first)
    items.sort((a, b) => a.createdAt.compareTo(b.createdAt));
    return items;
  }

  /// Remove a successfully synced item from the queue
  Future<void> removeSyncQueueItem(String itemId) async {
    await _syncQueueBox?.delete(itemId);
    _logger.d('Removed sync queue item: $itemId');
  }

  /// Get count of pending sync items
  int get pendingSyncCount => _syncQueueBox?.length ?? 0;

  /// Mark a sync item as failed with retry count
  Future<void> markSyncItemFailed(String itemId, {String? error}) async {
    final itemJson = _syncQueueBox?.get(itemId);
    if (itemJson == null) return;

    try {
      final item = SyncQueueItem.fromJson(jsonDecode(itemJson));
      final updatedItem = item.copyWith(
        retryCount: item.retryCount + 1,
        lastError: error,
        lastAttempt: DateTime.now(),
      );
      await _syncQueueBox?.put(itemId, jsonEncode(updatedItem.toJson()));
    } catch (e) {
      _logger.e('Error updating sync queue item', error: e);
    }
  }

  // ==========================================
  // CACHE MANAGEMENT
  // ==========================================

  /// Clear all cached data
  Future<void> clearAllCache() async {
    await _lock.synchronized(() async {
      await _ridesBox?.clear();
      await _userDataBox?.clear();
      _logger.i('All cache cleared');
    });
  }

  /// Clear expired cache entries
  Future<void> clearExpiredCache() async {
    await _lock.synchronized(() async {
      int clearedCount = 0;

      // Clear expired rides
      final expiredRideKeys = <String>[];
      for (final key in _ridesBox?.keys ?? []) {
        final cachedJson = _ridesBox?.get(key);
        if (cachedJson != null) {
          try {
            final cachedData = CachedData.fromJson(jsonDecode(cachedJson));
            if (cachedData.isExpired) {
              expiredRideKeys.add(key as String);
            }
          } catch (_) {
            expiredRideKeys.add(key as String);
          }
        }
      }
      await _ridesBox?.deleteAll(expiredRideKeys);
      clearedCount += expiredRideKeys.length;

      // Clear expired user data
      final expiredUserDataKeys = <String>[];
      for (final key in _userDataBox?.keys ?? []) {
        final cachedJson = _userDataBox?.get(key);
        if (cachedJson != null) {
          try {
            final cachedData = CachedData.fromJson(jsonDecode(cachedJson));
            if (cachedData.isExpired) {
              expiredUserDataKeys.add(key as String);
            }
          } catch (_) {
            expiredUserDataKeys.add(key as String);
          }
        }
      }
      await _userDataBox?.deleteAll(expiredUserDataKeys);
      clearedCount += expiredUserDataKeys.length;

      _logger.i('Cleared $clearedCount expired cache entries');
    });
  }

  /// Get cache statistics
  Future<Map<String, dynamic>> getCacheStats() async {
    return {
      'ridesCount': _ridesBox?.length ?? 0,
      'userDataCount': _userDataBox?.length ?? 0,
      'pendingSyncCount': _syncQueueBox?.length ?? 0,
    };
  }

  /// Dispose and close all boxes
  Future<void> dispose() async {
    await _ridesBox?.close();
    await _userDataBox?.close();
    await _syncQueueBox?.close();
    await _metadataBox?.close();
    _isInitialized = false;
  }
}
