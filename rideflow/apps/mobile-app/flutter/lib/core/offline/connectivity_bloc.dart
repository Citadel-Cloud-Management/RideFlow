import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:logger/logger.dart';

import 'offline_storage_service.dart';
import 'sync_service.dart';

// ==========================================
// EVENTS
// ==========================================

abstract class ConnectivityEvent extends Equatable {
  const ConnectivityEvent();

  @override
  List<Object?> get props => [];
}

class StartConnectivityMonitoring extends ConnectivityEvent {}

class StopConnectivityMonitoring extends ConnectivityEvent {}

class CheckConnectivity extends ConnectivityEvent {}

class ConnectivityChanged extends ConnectivityEvent {
  final List<ConnectivityResult> result;

  const ConnectivityChanged(this.result);

  @override
  List<Object?> get props => [result];
}

class TriggerSync extends ConnectivityEvent {}

// ==========================================
// STATE
// ==========================================

class ConnectivityState extends Equatable {
  final bool isConnected;
  final ConnectivityType connectionType;
  final int pendingSyncCount;
  final bool isSyncing;
  final DateTime? lastSyncTime;

  const ConnectivityState({
    required this.isConnected,
    required this.connectionType,
    this.pendingSyncCount = 0,
    this.isSyncing = false,
    this.lastSyncTime,
  });

  factory ConnectivityState.initial() {
    return const ConnectivityState(
      isConnected: true,
      connectionType: ConnectivityType.unknown,
    );
  }

  ConnectivityState copyWith({
    bool? isConnected,
    ConnectivityType? connectionType,
    int? pendingSyncCount,
    bool? isSyncing,
    DateTime? lastSyncTime,
  }) {
    return ConnectivityState(
      isConnected: isConnected ?? this.isConnected,
      connectionType: connectionType ?? this.connectionType,
      pendingSyncCount: pendingSyncCount ?? this.pendingSyncCount,
      isSyncing: isSyncing ?? this.isSyncing,
      lastSyncTime: lastSyncTime ?? this.lastSyncTime,
    );
  }

  @override
  List<Object?> get props => [
        isConnected,
        connectionType,
        pendingSyncCount,
        isSyncing,
        lastSyncTime,
      ];
}

enum ConnectivityType {
  wifi,
  mobile,
  ethernet,
  vpn,
  bluetooth,
  other,
  none,
  unknown,
}

// ==========================================
// BLOC
// ==========================================

@injectable
class ConnectivityBloc extends Bloc<ConnectivityEvent, ConnectivityState> {
  final Connectivity _connectivity;
  final SyncService _syncService;
  final OfflineStorageService _offlineStorage;
  final Logger _logger = Logger();

  StreamSubscription<List<ConnectivityResult>>? _connectivitySubscription;
  bool _wasOffline = false;

  ConnectivityBloc(
    this._connectivity,
    this._syncService,
    this._offlineStorage,
  ) : super(ConnectivityState.initial()) {
    on<StartConnectivityMonitoring>(_onStartMonitoring);
    on<StopConnectivityMonitoring>(_onStopMonitoring);
    on<CheckConnectivity>(_onCheckConnectivity);
    on<ConnectivityChanged>(_onConnectivityChanged);
    on<TriggerSync>(_onTriggerSync);
  }

  Future<void> _onStartMonitoring(
    StartConnectivityMonitoring event,
    Emitter<ConnectivityState> emit,
  ) async {
    // Check initial connectivity
    add(CheckConnectivity());

    // Subscribe to connectivity changes
    _connectivitySubscription?.cancel();
    _connectivitySubscription = _connectivity.onConnectivityChanged.listen(
      (result) => add(ConnectivityChanged(result)),
    );

    _logger.i('Connectivity monitoring started');
  }

  Future<void> _onStopMonitoring(
    StopConnectivityMonitoring event,
    Emitter<ConnectivityState> emit,
  ) async {
    _connectivitySubscription?.cancel();
    _connectivitySubscription = null;
    _logger.i('Connectivity monitoring stopped');
  }

  Future<void> _onCheckConnectivity(
    CheckConnectivity event,
    Emitter<ConnectivityState> emit,
  ) async {
    try {
      final result = await _connectivity.checkConnectivity();
      add(ConnectivityChanged(result));
    } catch (e) {
      _logger.e('Error checking connectivity', error: e);
    }
  }

  Future<void> _onConnectivityChanged(
    ConnectivityChanged event,
    Emitter<ConnectivityState> emit,
  ) async {
    final isConnected = !event.result.contains(ConnectivityResult.none);
    final connectionType = _mapConnectivityResult(event.result);

    // Check for pending sync items
    final pendingCount = _offlineStorage.pendingSyncCount;

    emit(state.copyWith(
      isConnected: isConnected,
      connectionType: connectionType,
      pendingSyncCount: pendingCount,
    ));

    _logger.i('Connectivity changed: $connectionType, connected: $isConnected');

    // If we just came back online, trigger sync
    if (isConnected && _wasOffline) {
      _logger.i('Connection restored, triggering sync');
      add(TriggerSync());
    }

    _wasOffline = !isConnected;
  }

  Future<void> _onTriggerSync(
    TriggerSync event,
    Emitter<ConnectivityState> emit,
  ) async {
    if (!state.isConnected || state.isSyncing) {
      return;
    }

    emit(state.copyWith(isSyncing: true));

    try {
      final result = await _syncService.syncAll();

      final pendingCount = _offlineStorage.pendingSyncCount;
      emit(state.copyWith(
        isSyncing: false,
        pendingSyncCount: pendingCount,
        lastSyncTime: result != SyncResult.failed ? DateTime.now() : state.lastSyncTime,
      ));

      _logger.i('Sync completed with result: $result');
    } catch (e) {
      _logger.e('Sync failed', error: e);
      emit(state.copyWith(isSyncing: false));
    }
  }

  ConnectivityType _mapConnectivityResult(List<ConnectivityResult> results) {
    if (results.contains(ConnectivityResult.wifi)) {
      return ConnectivityType.wifi;
    } else if (results.contains(ConnectivityResult.mobile)) {
      return ConnectivityType.mobile;
    } else if (results.contains(ConnectivityResult.ethernet)) {
      return ConnectivityType.ethernet;
    } else if (results.contains(ConnectivityResult.vpn)) {
      return ConnectivityType.vpn;
    } else if (results.contains(ConnectivityResult.bluetooth)) {
      return ConnectivityType.bluetooth;
    } else if (results.contains(ConnectivityResult.other)) {
      return ConnectivityType.other;
    } else if (results.contains(ConnectivityResult.none)) {
      return ConnectivityType.none;
    }
    return ConnectivityType.unknown;
  }

  @override
  Future<void> close() {
    _connectivitySubscription?.cancel();
    return super.close();
  }
}
