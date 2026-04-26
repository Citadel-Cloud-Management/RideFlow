/// Configuration for deep linking
class DeepLinkConfig {
  DeepLinkConfig._();

  /// Custom URL scheme for the app
  static const String scheme = 'rideflow';

  /// Host for custom scheme links
  static const String host = 'app';

  /// Domain for universal links (iOS) / App Links (Android)
  static const String universalLinkDomain = 'rideflow.app';

  /// Alternative domains for universal links
  static const List<String> alternativeDomains = [
    'www.rideflow.app',
    'links.rideflow.app',
  ];

  /// Path prefixes that should be handled as deep links
  static const List<String> handledPaths = [
    '/share',
    '/track',
    '/referral',
    '/invite',
    '/promo',
    '/offer',
    '/profile',
    '/payment',
    '/wallet',
    '/settings',
    '/support',
    '/help',
  ];

  /// Check if a path should be handled as a deep link
  static bool shouldHandlePath(String path) {
    return handledPaths.any((prefix) => path.startsWith(prefix));
  }
}

/// Platform-specific deep link configuration
///
/// Android (AndroidManifest.xml):
/// ```xml
/// <intent-filter android:autoVerify="true">
///     <action android:name="android.intent.action.VIEW" />
///     <category android:name="android.intent.category.DEFAULT" />
///     <category android:name="android.intent.category.BROWSABLE" />
///     <data android:scheme="https" android:host="rideflow.app" />
///     <data android:scheme="https" android:host="www.rideflow.app" />
///     <data android:scheme="https" android:host="links.rideflow.app" />
/// </intent-filter>
/// <intent-filter>
///     <action android:name="android.intent.action.VIEW" />
///     <category android:name="android.intent.category.DEFAULT" />
///     <category android:name="android.intent.category.BROWSABLE" />
///     <data android:scheme="rideflow" android:host="app" />
/// </intent-filter>
/// ```
///
/// iOS (Info.plist):
/// ```xml
/// <key>CFBundleURLTypes</key>
/// <array>
///     <dict>
///         <key>CFBundleURLSchemes</key>
///         <array>
///             <string>rideflow</string>
///         </array>
///         <key>CFBundleURLName</key>
///         <string>com.rideflow.app</string>
///     </dict>
/// </array>
/// <key>FlutterDeepLinkingEnabled</key>
/// <true/>
/// ```
///
/// Associated Domains (iOS) - add to Runner.entitlements:
/// ```xml
/// <key>com.apple.developer.associated-domains</key>
/// <array>
///     <string>applinks:rideflow.app</string>
///     <string>applinks:www.rideflow.app</string>
///     <string>applinks:links.rideflow.app</string>
/// </array>
/// ```
