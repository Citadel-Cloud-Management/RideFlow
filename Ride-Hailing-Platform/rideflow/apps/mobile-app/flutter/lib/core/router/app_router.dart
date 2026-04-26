import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:injectable/injectable.dart';

/// App router configuration using go_router
@lazySingleton
class AppRouter {
  late final GoRouter router;

  AppRouter() {
    router = GoRouter(
      initialLocation: '/splash',
      debugLogDiagnostics: true,
      routes: [
        // Splash screen
        GoRoute(
          path: '/splash',
          name: 'splash',
          builder: (context, state) => const _PlaceholderScreen(title: 'Splash'),
        ),

        // Auth routes
        GoRoute(
          path: '/login',
          name: 'login',
          builder: (context, state) => const _PlaceholderScreen(title: 'Login'),
        ),
        GoRoute(
          path: '/register',
          name: 'register',
          builder: (context, state) => const _PlaceholderScreen(title: 'Register'),
        ),
        GoRoute(
          path: '/otp',
          name: 'otp',
          builder: (context, state) => const _PlaceholderScreen(title: 'OTP Verification'),
        ),

        // Main routes
        GoRoute(
          path: '/home',
          name: 'home',
          builder: (context, state) => const _PlaceholderScreen(title: 'Home'),
        ),

        // Ride routes
        GoRoute(
          path: '/ride/:rideId',
          name: 'ride-details',
          builder: (context, state) {
            final rideId = state.pathParameters['rideId'];
            return _PlaceholderScreen(title: 'Ride: $rideId');
          },
          routes: [
            GoRoute(
              path: 'rate',
              name: 'ride-rate',
              builder: (context, state) {
                final rideId = state.pathParameters['rideId'];
                return _PlaceholderScreen(title: 'Rate Ride: $rideId');
              },
            ),
          ],
        ),
        GoRoute(
          path: '/book',
          name: 'book-ride',
          builder: (context, state) => const _PlaceholderScreen(title: 'Book Ride'),
        ),
        GoRoute(
          path: '/track/:rideId',
          name: 'track-ride',
          builder: (context, state) {
            final rideId = state.pathParameters['rideId'];
            return _PlaceholderScreen(title: 'Track Ride: $rideId');
          },
        ),

        // Sharing routes
        GoRoute(
          path: '/share/ride/:rideId',
          name: 'share-ride',
          builder: (context, state) {
            final rideId = state.pathParameters['rideId'];
            return _PlaceholderScreen(title: 'Shared Ride: $rideId');
          },
        ),

        // Referral routes
        GoRoute(
          path: '/referral',
          name: 'referral',
          builder: (context, state) {
            final code = state.uri.queryParameters['code'];
            return _PlaceholderScreen(title: 'Referral: ${code ?? 'No code'}');
          },
        ),

        // Promo routes
        GoRoute(
          path: '/promo',
          name: 'promo',
          builder: (context, state) {
            final code = state.uri.queryParameters['code'];
            return _PlaceholderScreen(title: 'Promo: ${code ?? 'No code'}');
          },
        ),
        GoRoute(
          path: '/promos',
          name: 'promos',
          builder: (context, state) => const _PlaceholderScreen(title: 'All Promos'),
        ),

        // Profile routes
        GoRoute(
          path: '/profile',
          name: 'profile',
          builder: (context, state) => const _PlaceholderScreen(title: 'Profile'),
        ),

        // Payment routes
        GoRoute(
          path: '/payment',
          name: 'payment',
          builder: (context, state) => const _PlaceholderScreen(title: 'Payment'),
          routes: [
            GoRoute(
              path: 'add-card',
              name: 'add-card',
              builder: (context, state) => const _PlaceholderScreen(title: 'Add Card'),
            ),
            GoRoute(
              path: 'topup',
              name: 'topup',
              builder: (context, state) => const _PlaceholderScreen(title: 'Top Up Wallet'),
            ),
            GoRoute(
              path: 'transaction/:transactionId',
              name: 'transaction',
              builder: (context, state) {
                final transactionId = state.pathParameters['transactionId'];
                return _PlaceholderScreen(title: 'Transaction: $transactionId');
              },
            ),
          ],
        ),

        // History routes
        GoRoute(
          path: '/history',
          name: 'history',
          builder: (context, state) => const _PlaceholderScreen(title: 'Ride History'),
        ),

        // Settings routes
        GoRoute(
          path: '/settings',
          name: 'settings',
          builder: (context, state) => const _PlaceholderScreen(title: 'Settings'),
          routes: [
            GoRoute(
              path: ':section',
              name: 'settings-section',
              builder: (context, state) {
                final section = state.pathParameters['section'];
                return _PlaceholderScreen(title: 'Settings: $section');
              },
            ),
          ],
        ),

        // Support routes
        GoRoute(
          path: '/support',
          name: 'support',
          builder: (context, state) => const _PlaceholderScreen(title: 'Support'),
          routes: [
            GoRoute(
              path: 'ticket/:ticketId',
              name: 'support-ticket',
              builder: (context, state) {
                final ticketId = state.pathParameters['ticketId'];
                return _PlaceholderScreen(title: 'Ticket: $ticketId');
              },
            ),
          ],
        ),

        // Loyalty routes
        GoRoute(
          path: '/loyalty',
          name: 'loyalty',
          builder: (context, state) => const _PlaceholderScreen(title: 'Loyalty'),
        ),

        // Chat routes
        GoRoute(
          path: '/chat/:rideId',
          name: 'chat',
          builder: (context, state) {
            final rideId = state.pathParameters['rideId'];
            return _PlaceholderScreen(title: 'Chat: $rideId');
          },
        ),
        GoRoute(
          path: '/messages',
          name: 'messages',
          builder: (context, state) => const _PlaceholderScreen(title: 'Messages'),
        ),

        // Safety routes
        GoRoute(
          path: '/safety',
          name: 'safety',
          builder: (context, state) => const _PlaceholderScreen(title: 'Safety'),
        ),

        // Driver routes
        GoRoute(
          path: '/driver',
          name: 'driver',
          builder: (context, state) => const _PlaceholderScreen(title: 'Driver Home'),
          routes: [
            GoRoute(
              path: 'home',
              name: 'driver-home',
              builder: (context, state) => const _PlaceholderScreen(title: 'Driver Home'),
            ),
            GoRoute(
              path: 'ride-request/:rideId',
              name: 'driver-ride-request',
              builder: (context, state) {
                final rideId = state.pathParameters['rideId'];
                return _PlaceholderScreen(title: 'Ride Request: $rideId');
              },
            ),
            GoRoute(
              path: 'earnings',
              name: 'driver-earnings',
              builder: (context, state) => const _PlaceholderScreen(title: 'Earnings'),
            ),
          ],
        ),
      ],
      errorBuilder: (context, state) => _ErrorScreen(error: state.error),
    );
  }
}

/// Placeholder screen for development
class _PlaceholderScreen extends StatelessWidget {
  final String title;

  const _PlaceholderScreen({required this.title});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.construction, size: 64, color: Colors.grey),
            const SizedBox(height: 16),
            Text(
              title,
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 8),
            const Text(
              'Screen under construction',
              style: TextStyle(color: Colors.grey),
            ),
          ],
        ),
      ),
    );
  }
}

/// Error screen for navigation errors
class _ErrorScreen extends StatelessWidget {
  final Exception? error;

  const _ErrorScreen({this.error});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Error')),
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.error_outline, size: 64, color: Colors.red),
            const SizedBox(height: 16),
            const Text(
              'Page not found',
              style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            if (error != null)
              Text(
                error.toString(),
                style: const TextStyle(color: Colors.grey),
                textAlign: TextAlign.center,
              ),
            const SizedBox(height: 24),
            ElevatedButton(
              onPressed: () => context.go('/home'),
              child: const Text('Go Home'),
            ),
          ],
        ),
      ),
    );
  }
}
