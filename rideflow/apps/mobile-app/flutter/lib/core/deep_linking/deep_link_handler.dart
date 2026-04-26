import 'dart:async';

import 'package:app_links/app_links.dart';
import 'package:flutter/foundation.dart';
import 'package:go_router/go_router.dart';
import 'package:injectable/injectable.dart';
import 'package:logger/logger.dart';
import 'package:rxdart/rxdart.dart';

import 'deep_link_config.dart';

/// Parsed deep link data
class DeepLinkData {
  final String path;
  final Map<String, String> queryParams;
  final DeepLinkType type;
  final String? rideId;
  final String? referralCode;
  final String? promoCode;
  final Map<String, dynamic> extra;

  DeepLinkData({
    required this.path,
    required this.queryParams,
    required this.type,
    this.rideId,
    this.referralCode,
    this.promoCode,
    this.extra = const {},
  });

  @override
  String toString() {
    return 'DeepLinkData(path: $path, type: $type, rideId: $rideId)';
  }
}

/// Types of deep links supported
enum DeepLinkType {
  rideShare,
  rideTracking,
  referral,
  promo,
  profile,
  payment,
  settings,
  support,
  unknown,
}

/// Handler for deep links and app links
@lazySingleton
class DeepLinkHandler {
  final AppLinks _appLinks = AppLinks();
  final Logger _logger = Logger();

  final _deepLinkController = BehaviorSubject<DeepLinkData>();
  StreamSubscription<Uri>? _linkSubscription;
  GoRouter? _router;
  bool _isInitialized = false;

  /// Stream of incoming deep links
  Stream<DeepLinkData> get deepLinkStream => _deepLinkController.stream;

  /// Initialize the deep link handler
  Future<void> initialize(GoRouter router) async {
    if (_isInitialized) return;

    _router = router;

    try {
      // Handle initial link (app opened from link)
      final initialLink = await _appLinks.getInitialLink();
      if (initialLink != null) {
        _handleDeepLink(initialLink);
      }

      // Listen for incoming links while app is running
      _linkSubscription = _appLinks.uriLinkStream.listen(
        _handleDeepLink,
        onError: (error) {
          _logger.e('Error receiving deep link', error: error);
        },
      );

      _isInitialized = true;
      _logger.i('Deep link handler initialized');
    } catch (e, stackTrace) {
      _logger.e('Failed to initialize deep link handler',
          error: e, stackTrace: stackTrace);
    }
  }

  /// Handle an incoming deep link
  void _handleDeepLink(Uri uri) {
    _logger.d('Received deep link: $uri');

    final deepLinkData = parseDeepLink(uri);
    _deepLinkController.add(deepLinkData);

    // Navigate to the appropriate route
    _navigateToRoute(deepLinkData);
  }

  /// Parse a URI into structured deep link data
  DeepLinkData parseDeepLink(Uri uri) {
    final path = uri.path;
    final queryParams = uri.queryParameters;
    final pathSegments = uri.pathSegments;

    DeepLinkType type = DeepLinkType.unknown;
    String? rideId;
    String? referralCode;
    String? promoCode;
    final extra = <String, dynamic>{};

    // Parse based on path patterns
    if (pathSegments.isNotEmpty) {
      switch (pathSegments.first) {
        case 'share':
        case 'trip':
          type = DeepLinkType.rideShare;
          if (pathSegments.length > 1) {
            rideId = pathSegments[1];
          }
          break;

        case 'track':
          type = DeepLinkType.rideTracking;
          if (pathSegments.length > 1) {
            rideId = pathSegments[1];
          }
          break;

        case 'referral':
        case 'invite':
          type = DeepLinkType.referral;
          referralCode = queryParams['code'] ?? (pathSegments.length > 1 ? pathSegments[1] : null);
          break;

        case 'promo':
        case 'offer':
          type = DeepLinkType.promo;
          promoCode = queryParams['code'] ?? (pathSegments.length > 1 ? pathSegments[1] : null);
          break;

        case 'profile':
          type = DeepLinkType.profile;
          break;

        case 'payment':
        case 'wallet':
          type = DeepLinkType.payment;
          if (pathSegments.length > 1) {
            extra['action'] = pathSegments[1]; // e.g., 'add-card', 'topup'
          }
          break;

        case 'settings':
          type = DeepLinkType.settings;
          if (pathSegments.length > 1) {
            extra['section'] = pathSegments[1];
          }
          break;

        case 'support':
        case 'help':
          type = DeepLinkType.support;
          if (queryParams.containsKey('ticket')) {
            extra['ticketId'] = queryParams['ticket'];
          }
          break;
      }
    }

    return DeepLinkData(
      path: path,
      queryParams: queryParams,
      type: type,
      rideId: rideId,
      referralCode: referralCode,
      promoCode: promoCode,
      extra: extra,
    );
  }

  /// Navigate to the appropriate route based on deep link data
  void _navigateToRoute(DeepLinkData data) {
    if (_router == null) {
      _logger.w('Router not initialized, cannot navigate');
      return;
    }

    final route = _getRouteForDeepLink(data);
    if (route != null) {
      _logger.i('Navigating to route: $route');
      _router!.go(route);
    }
  }

  /// Get the route path for a deep link
  String? _getRouteForDeepLink(DeepLinkData data) {
    switch (data.type) {
      case DeepLinkType.rideShare:
        if (data.rideId != null) {
          return '/share/ride/${data.rideId}';
        }
        return '/home';

      case DeepLinkType.rideTracking:
        if (data.rideId != null) {
          return '/track/${data.rideId}';
        }
        return '/home';

      case DeepLinkType.referral:
        if (data.referralCode != null) {
          return '/referral?code=${data.referralCode}';
        }
        return '/referral';

      case DeepLinkType.promo:
        if (data.promoCode != null) {
          return '/promo?code=${data.promoCode}';
        }
        return '/promos';

      case DeepLinkType.profile:
        return '/profile';

      case DeepLinkType.payment:
        final action = data.extra['action'] as String?;
        if (action != null) {
          return '/payment/$action';
        }
        return '/payment';

      case DeepLinkType.settings:
        final section = data.extra['section'] as String?;
        if (section != null) {
          return '/settings/$section';
        }
        return '/settings';

      case DeepLinkType.support:
        final ticketId = data.extra['ticketId'] as String?;
        if (ticketId != null) {
          return '/support/ticket/$ticketId';
        }
        return '/support';

      case DeepLinkType.unknown:
        return null;
    }
  }

  /// Generate a shareable deep link for a ride
  String generateRideShareLink(String rideId) {
    return '${DeepLinkConfig.scheme}://${DeepLinkConfig.host}/share/$rideId';
  }

  /// Generate a ride tracking link
  String generateRideTrackingLink(String rideId) {
    return '${DeepLinkConfig.scheme}://${DeepLinkConfig.host}/track/$rideId';
  }

  /// Generate a referral link
  String generateReferralLink(String referralCode) {
    return '${DeepLinkConfig.scheme}://${DeepLinkConfig.host}/referral?code=$referralCode';
  }

  /// Generate a promo link
  String generatePromoLink(String promoCode) {
    return '${DeepLinkConfig.scheme}://${DeepLinkConfig.host}/promo?code=$promoCode';
  }

  /// Generate a universal link (HTTPS)
  String generateUniversalLink(String path) {
    return 'https://${DeepLinkConfig.universalLinkDomain}$path';
  }

  /// Handle a deep link manually (e.g., from notification)
  void handleLink(String link) {
    try {
      final uri = Uri.parse(link);
      _handleDeepLink(uri);
    } catch (e) {
      _logger.e('Error parsing deep link: $link', error: e);
    }
  }

  /// Dispose resources
  void dispose() {
    _linkSubscription?.cancel();
    _deepLinkController.close();
    _isInitialized = false;
  }
}
