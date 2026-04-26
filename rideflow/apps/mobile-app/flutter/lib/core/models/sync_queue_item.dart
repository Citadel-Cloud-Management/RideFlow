import 'package:uuid/uuid.dart';

/// Types of operations that can be queued for sync
enum SyncOperation {
  createRide,
  updateRide,
  cancelRide,
  rateRide,
  updateProfile,
  addSavedPlace,
  deleteSavedPlace,
  updateLocation,
}

/// Model for a queued sync operation
class SyncQueueItem {
  final String id;
  final SyncOperation operation;
  final Map<String, dynamic> data;
  final DateTime createdAt;
  final int retryCount;
  final String? lastError;
  final DateTime? lastAttempt;
  final SyncPriority priority;

  SyncQueueItem({
    required this.id,
    required this.operation,
    required this.data,
    required this.createdAt,
    this.retryCount = 0,
    this.lastError,
    this.lastAttempt,
    this.priority = SyncPriority.normal,
  });

  /// Create a new sync queue item with generated ID
  factory SyncQueueItem.create({
    required SyncOperation operation,
    required Map<String, dynamic> data,
    SyncPriority priority = SyncPriority.normal,
  }) {
    return SyncQueueItem(
      id: const Uuid().v4(),
      operation: operation,
      data: data,
      createdAt: DateTime.now(),
      priority: priority,
    );
  }

  /// Create a copy with updated fields
  SyncQueueItem copyWith({
    String? id,
    SyncOperation? operation,
    Map<String, dynamic>? data,
    DateTime? createdAt,
    int? retryCount,
    String? lastError,
    DateTime? lastAttempt,
    SyncPriority? priority,
  }) {
    return SyncQueueItem(
      id: id ?? this.id,
      operation: operation ?? this.operation,
      data: data ?? this.data,
      createdAt: createdAt ?? this.createdAt,
      retryCount: retryCount ?? this.retryCount,
      lastError: lastError ?? this.lastError,
      lastAttempt: lastAttempt ?? this.lastAttempt,
      priority: priority ?? this.priority,
    );
  }

  factory SyncQueueItem.fromJson(Map<String, dynamic> json) {
    return SyncQueueItem(
      id: json['id'] as String,
      operation: SyncOperation.values.firstWhere(
        (e) => e.name == json['operation'],
        orElse: () => SyncOperation.updateProfile,
      ),
      data: json['data'] as Map<String, dynamic>,
      createdAt: DateTime.parse(json['createdAt'] as String),
      retryCount: json['retryCount'] as int? ?? 0,
      lastError: json['lastError'] as String?,
      lastAttempt: json['lastAttempt'] != null
          ? DateTime.parse(json['lastAttempt'] as String)
          : null,
      priority: SyncPriority.values.firstWhere(
        (e) => e.name == json['priority'],
        orElse: () => SyncPriority.normal,
      ),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'operation': operation.name,
      'data': data,
      'createdAt': createdAt.toIso8601String(),
      'retryCount': retryCount,
      'lastError': lastError,
      'lastAttempt': lastAttempt?.toIso8601String(),
      'priority': priority.name,
    };
  }

  /// Check if this item should be retried
  bool get shouldRetry => retryCount < 3;

  /// Check if this is a high priority operation
  bool get isHighPriority => priority == SyncPriority.high;

  @override
  String toString() {
    return 'SyncQueueItem(id: $id, operation: $operation, retryCount: $retryCount)';
  }
}

/// Priority levels for sync operations
enum SyncPriority {
  low,
  normal,
  high,
}
