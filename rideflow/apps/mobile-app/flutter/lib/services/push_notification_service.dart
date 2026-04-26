import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:injectable/injectable.dart';
import 'package:logger/logger.dart';
import 'package:rxdart/rxdart.dart';

/// Background message handler (must be top-level function)
@pragma('vm:entry-point')
Future<void> _firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  await Firebase.initializeApp();
  PushNotificationService._handleBackgroundMessage(message);
}

/// Types of notifications the app handles
enum NotificationType {
  rideUpdate,
  rideRequest,
  rideAccepted,
  driverArriving,
  driverArrived,
  rideStarted,
  rideCompleted,
  rideCancelled,
  promotion,
  loyalty,
  payment,
  system,
  chat,
  safety,
  unknown,
}

/// Parsed notification data
class NotificationData {
  final String id;
  final NotificationType type;
  final String title;
  final String body;
  final Map<String, dynamic> payload;
  final DateTime receivedAt;

  NotificationData({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.payload,
    required this.receivedAt,
  });

  factory NotificationData.fromRemoteMessage(RemoteMessage message) {
    final data = message.data;
    final notification = message.notification;

    return NotificationData(
      id: message.messageId ?? DateTime.now().millisecondsSinceEpoch.toString(),
      type: _parseNotificationType(data['type'] as String?),
      title: notification?.title ?? data['title'] as String? ?? 'RideFlow',
      body: notification?.body ?? data['body'] as String? ?? '',
      payload: data,
      receivedAt: message.sentTime ?? DateTime.now(),
    );
  }

  static NotificationType _parseNotificationType(String? type) {
    switch (type?.toLowerCase()) {
      case 'ride_update':
        return NotificationType.rideUpdate;
      case 'ride_request':
        return NotificationType.rideRequest;
      case 'ride_accepted':
        return NotificationType.rideAccepted;
      case 'driver_arriving':
        return NotificationType.driverArriving;
      case 'driver_arrived':
        return NotificationType.driverArrived;
      case 'ride_started':
        return NotificationType.rideStarted;
      case 'ride_completed':
        return NotificationType.rideCompleted;
      case 'ride_cancelled':
        return NotificationType.rideCancelled;
      case 'promotion':
        return NotificationType.promotion;
      case 'loyalty':
        return NotificationType.loyalty;
      case 'payment':
        return NotificationType.payment;
      case 'system':
        return NotificationType.system;
      case 'chat':
        return NotificationType.chat;
      case 'safety':
        return NotificationType.safety;
      default:
        return NotificationType.unknown;
    }
  }
}

/// Service for handling push notifications
@lazySingleton
class PushNotificationService {
  final FirebaseMessaging _firebaseMessaging = FirebaseMessaging.instance;
  final FlutterLocalNotificationsPlugin _localNotifications =
      FlutterLocalNotificationsPlugin();
  final Logger _logger = Logger();

  static final _backgroundMessageController =
      BehaviorSubject<NotificationData>();

  final _foregroundMessageController = BehaviorSubject<NotificationData>();
  final _notificationOpenedController = BehaviorSubject<NotificationData>();
  final _tokenController = BehaviorSubject<String?>();

  String? _currentToken;
  bool _isInitialized = false;

  /// Stream of foreground notifications
  Stream<NotificationData> get foregroundNotifications =>
      _foregroundMessageController.stream;

  /// Stream of notifications that were opened by the user
  Stream<NotificationData> get notificationOpened =>
      _notificationOpenedController.stream;

  /// Stream of FCM token updates
  Stream<String?> get tokenStream => _tokenController.stream;

  /// Current FCM token
  String? get currentToken => _currentToken;

  /// Initialize push notification service
  Future<void> initialize() async {
    if (_isInitialized) return;

    try {
      // Initialize Firebase
      await Firebase.initializeApp();

      // Request permissions
      await _requestPermissions();

      // Configure local notifications
      await _configureLocalNotifications();

      // Set up message handlers
      await _setupMessageHandlers();

      // Get initial token
      await _getToken();

      // Listen for token refreshes
      _firebaseMessaging.onTokenRefresh.listen((token) {
        _currentToken = token;
        _tokenController.add(token);
        _logger.i('FCM token refreshed');
      });

      _isInitialized = true;
      _logger.i('Push notification service initialized');
    } catch (e, stackTrace) {
      _logger.e('Failed to initialize push notifications',
          error: e, stackTrace: stackTrace);
    }
  }

  /// Request notification permissions
  Future<NotificationSettings> _requestPermissions() async {
    final settings = await _firebaseMessaging.requestPermission(
      alert: true,
      announcement: false,
      badge: true,
      carPlay: false,
      criticalAlert: false,
      provisional: false,
      sound: true,
    );

    _logger.i('Notification permission status: ${settings.authorizationStatus}');
    return settings;
  }

  /// Configure local notifications
  Future<void> _configureLocalNotifications() async {
    const androidSettings = AndroidInitializationSettings('@mipmap/ic_launcher');
    const iosSettings = DarwinInitializationSettings(
      requestAlertPermission: true,
      requestBadgePermission: true,
      requestSoundPermission: true,
    );

    const initSettings = InitializationSettings(
      android: androidSettings,
      iOS: iosSettings,
    );

    await _localNotifications.initialize(
      initSettings,
      onDidReceiveNotificationResponse: _onNotificationTapped,
      onDidReceiveBackgroundNotificationResponse: _onBackgroundNotificationTapped,
    );

    // Create notification channels for Android
    if (Platform.isAndroid) {
      await _createNotificationChannels();
    }
  }

  /// Create Android notification channels
  Future<void> _createNotificationChannels() async {
    const channels = [
      AndroidNotificationChannel(
        'ride_updates',
        'Ride Updates',
        description: 'Notifications about your ride status',
        importance: Importance.high,
      ),
      AndroidNotificationChannel(
        'promotions',
        'Promotions',
        description: 'Special offers and promotions',
        importance: Importance.defaultImportance,
      ),
      AndroidNotificationChannel(
        'chat',
        'Chat Messages',
        description: 'Messages from drivers or riders',
        importance: Importance.high,
      ),
      AndroidNotificationChannel(
        'system',
        'System Notifications',
        description: 'Important system updates',
        importance: Importance.high,
      ),
    ];

    final androidPlugin =
        _localNotifications.resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin>();

    for (final channel in channels) {
      await androidPlugin?.createNotificationChannel(channel);
    }
  }

  /// Set up FCM message handlers
  Future<void> _setupMessageHandlers() async {
    // Handle background messages
    FirebaseMessaging.onBackgroundMessage(_firebaseMessagingBackgroundHandler);

    // Handle foreground messages
    FirebaseMessaging.onMessage.listen(_handleForegroundMessage);

    // Handle notification opened from terminated state
    final initialMessage = await _firebaseMessaging.getInitialMessage();
    if (initialMessage != null) {
      _handleNotificationOpened(initialMessage);
    }

    // Handle notification opened from background state
    FirebaseMessaging.onMessageOpenedApp.listen(_handleNotificationOpened);
  }

  /// Handle foreground messages
  void _handleForegroundMessage(RemoteMessage message) {
    _logger.d('Received foreground message: ${message.messageId}');

    final notificationData = NotificationData.fromRemoteMessage(message);
    _foregroundMessageController.add(notificationData);

    // Show local notification
    _showLocalNotification(notificationData);
  }

  /// Handle background messages (static method for isolate)
  static void _handleBackgroundMessage(RemoteMessage message) {
    final notificationData = NotificationData.fromRemoteMessage(message);
    _backgroundMessageController.add(notificationData);
  }

  /// Handle when notification is opened
  void _handleNotificationOpened(RemoteMessage message) {
    _logger.d('Notification opened: ${message.messageId}');

    final notificationData = NotificationData.fromRemoteMessage(message);
    _notificationOpenedController.add(notificationData);
  }

  /// Handle local notification tap
  void _onNotificationTapped(NotificationResponse response) {
    _logger.d('Local notification tapped: ${response.id}');

    if (response.payload != null) {
      try {
        final payload = jsonDecode(response.payload!) as Map<String, dynamic>;
        final notificationData = NotificationData(
          id: response.id.toString(),
          type: NotificationData._parseNotificationType(payload['type'] as String?),
          title: payload['title'] as String? ?? '',
          body: payload['body'] as String? ?? '',
          payload: payload,
          receivedAt: DateTime.now(),
        );
        _notificationOpenedController.add(notificationData);
      } catch (e) {
        _logger.e('Error parsing notification payload', error: e);
      }
    }
  }

  /// Handle background notification tap
  @pragma('vm:entry-point')
  static void _onBackgroundNotificationTapped(NotificationResponse response) {
    // Handle in background isolate if needed
  }

  /// Show a local notification
  Future<void> _showLocalNotification(NotificationData data) async {
    final channelId = _getChannelForType(data.type);

    final androidDetails = AndroidNotificationDetails(
      channelId,
      channelId.replaceAll('_', ' ').toUpperCase(),
      importance: Importance.high,
      priority: Priority.high,
      showWhen: true,
      icon: '@mipmap/ic_launcher',
    );

    const iosDetails = DarwinNotificationDetails(
      presentAlert: true,
      presentBadge: true,
      presentSound: true,
    );

    final details = NotificationDetails(
      android: androidDetails,
      iOS: iosDetails,
    );

    await _localNotifications.show(
      data.id.hashCode,
      data.title,
      data.body,
      details,
      payload: jsonEncode(data.payload),
    );
  }

  /// Get the notification channel for a notification type
  String _getChannelForType(NotificationType type) {
    switch (type) {
      case NotificationType.rideUpdate:
      case NotificationType.rideRequest:
      case NotificationType.rideAccepted:
      case NotificationType.driverArriving:
      case NotificationType.driverArrived:
      case NotificationType.rideStarted:
      case NotificationType.rideCompleted:
      case NotificationType.rideCancelled:
        return 'ride_updates';
      case NotificationType.promotion:
      case NotificationType.loyalty:
        return 'promotions';
      case NotificationType.chat:
        return 'chat';
      case NotificationType.payment:
      case NotificationType.system:
      case NotificationType.safety:
      case NotificationType.unknown:
        return 'system';
    }
  }

  /// Get FCM token
  Future<String?> _getToken() async {
    try {
      _currentToken = await _firebaseMessaging.getToken();
      _tokenController.add(_currentToken);
      _logger.d('FCM token obtained');
      return _currentToken;
    } catch (e) {
      _logger.e('Error getting FCM token', error: e);
      return null;
    }
  }

  /// Subscribe to a topic
  Future<void> subscribeToTopic(String topic) async {
    try {
      await _firebaseMessaging.subscribeToTopic(topic);
      _logger.i('Subscribed to topic: $topic');
    } catch (e) {
      _logger.e('Error subscribing to topic: $topic', error: e);
    }
  }

  /// Unsubscribe from a topic
  Future<void> unsubscribeFromTopic(String topic) async {
    try {
      await _firebaseMessaging.unsubscribeFromTopic(topic);
      _logger.i('Unsubscribed from topic: $topic');
    } catch (e) {
      _logger.e('Error unsubscribing from topic: $topic', error: e);
    }
  }

  /// Get the deep link route for a notification
  String? getDeepLinkRoute(NotificationData data) {
    switch (data.type) {
      case NotificationType.rideUpdate:
      case NotificationType.rideAccepted:
      case NotificationType.driverArriving:
      case NotificationType.driverArrived:
      case NotificationType.rideStarted:
        final rideId = data.payload['rideId'] as String?;
        return rideId != null ? '/ride/$rideId' : '/home';

      case NotificationType.rideRequest:
        final rideId = data.payload['rideId'] as String?;
        return rideId != null ? '/driver/ride-request/$rideId' : '/driver/home';

      case NotificationType.rideCompleted:
        final rideId = data.payload['rideId'] as String?;
        return rideId != null ? '/ride/$rideId/rate' : '/history';

      case NotificationType.rideCancelled:
        return '/home';

      case NotificationType.promotion:
        final promoId = data.payload['promoId'] as String?;
        return promoId != null ? '/promo/$promoId' : '/promos';

      case NotificationType.loyalty:
        return '/loyalty';

      case NotificationType.payment:
        final transactionId = data.payload['transactionId'] as String?;
        return transactionId != null
            ? '/payment/transaction/$transactionId'
            : '/payment';

      case NotificationType.chat:
        final rideId = data.payload['rideId'] as String?;
        return rideId != null ? '/chat/$rideId' : '/messages';

      case NotificationType.safety:
        return '/safety';

      case NotificationType.system:
      case NotificationType.unknown:
        return null;
    }
  }

  /// Clear all notifications
  Future<void> clearAllNotifications() async {
    await _localNotifications.cancelAll();
  }

  /// Clear specific notification
  Future<void> clearNotification(int id) async {
    await _localNotifications.cancel(id);
  }

  /// Get pending notification count (iOS only)
  Future<int> getPendingNotificationCount() async {
    final pending = await _localNotifications.pendingNotificationRequests();
    return pending.length;
  }

  /// Dispose resources
  void dispose() {
    _foregroundMessageController.close();
    _notificationOpenedController.close();
    _tokenController.close();
  }
}
