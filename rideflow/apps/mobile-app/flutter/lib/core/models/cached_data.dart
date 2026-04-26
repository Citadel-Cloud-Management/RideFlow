/// Model for cached data with expiration tracking
class CachedData {
  final Map<String, dynamic> data;
  final DateTime cachedAt;
  final DateTime expiresAt;

  CachedData({
    required this.data,
    required this.cachedAt,
    required this.expiresAt,
  });

  /// Check if the cached data has expired
  bool get isExpired => DateTime.now().isAfter(expiresAt);

  /// Time remaining until expiration
  Duration get timeUntilExpiry => expiresAt.difference(DateTime.now());

  /// Check if data is still fresh (less than half its lifetime)
  bool get isFresh {
    final totalLifetime = expiresAt.difference(cachedAt);
    final elapsed = DateTime.now().difference(cachedAt);
    return elapsed < totalLifetime ~/ 2;
  }

  factory CachedData.fromJson(Map<String, dynamic> json) {
    return CachedData(
      data: json['data'] as Map<String, dynamic>,
      cachedAt: DateTime.parse(json['cachedAt'] as String),
      expiresAt: DateTime.parse(json['expiresAt'] as String),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'data': data,
      'cachedAt': cachedAt.toIso8601String(),
      'expiresAt': expiresAt.toIso8601String(),
    };
  }

  @override
  String toString() {
    return 'CachedData(cachedAt: $cachedAt, expiresAt: $expiresAt, isExpired: $isExpired)';
  }
}
