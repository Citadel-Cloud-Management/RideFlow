import Redis from 'ioredis';
import {
  IMapProvider,
  MapProvider,
  LatLng,
  Route,
  RouteRequest,
  DistanceMatrixRequest,
  DistanceMatrixResult,
  ETARequest,
  ETAResult,
  GeocodeRequest,
  GeocodeResult,
  PlaceSearchRequest,
  PlaceResult,
  AutocompleteRequest,
  AutocompletePrediction,
  TrafficRequest,
  TrafficResult,
} from '../types/maps';
import { GoogleMapsProvider } from '../providers/googleMapsProvider';
import { MapboxProvider } from '../providers/mapboxProvider';
import { HereProvider } from '../providers/hereProvider';
import { OsmProvider } from '../providers/osmProvider';
import { logger } from '../config/logger';

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

// Cache TTLs in seconds
const CACHE_TTL = {
  route: 3600,          // 1 hour
  distanceMatrix: 3600, // 1 hour
  eta: 60,              // 1 minute
  geocode: 86400,       // 24 hours
  places: 3600,         // 1 hour
  autocomplete: 1800,   // 30 minutes
  traffic: 120,         // 2 minutes
};

interface ProviderConfig {
  provider: MapProvider;
  weight: number;        // Load balancing weight
  isEnabled: boolean;
  features: string[];    // Supported features
}

export class MapsService {
  private providers: Map<MapProvider, IMapProvider> = new Map();
  private providerConfigs: ProviderConfig[] = [];
  private primaryProvider: MapProvider;

  constructor() {
    // Initialize providers
    this.providers.set(MapProvider.GOOGLE, new GoogleMapsProvider());
    this.providers.set(MapProvider.MAPBOX, new MapboxProvider());
    this.providers.set(MapProvider.HERE, new HereProvider());
    this.providers.set(MapProvider.OSM, new OsmProvider());

    // Default configuration
    this.providerConfigs = [
      {
        provider: MapProvider.GOOGLE,
        weight: 50,
        isEnabled: true,
        features: ['route', 'distanceMatrix', 'geocode', 'places', 'autocomplete', 'traffic', 'eta'],
      },
      {
        provider: MapProvider.MAPBOX,
        weight: 25,
        isEnabled: true,
        features: ['route', 'distanceMatrix', 'geocode', 'places', 'autocomplete', 'eta'],
      },
      {
        provider: MapProvider.HERE,
        weight: 15,
        isEnabled: true,
        features: ['route', 'distanceMatrix', 'geocode', 'places', 'autocomplete', 'traffic', 'eta'],
      },
      {
        provider: MapProvider.OSM,
        weight: 10,
        isEnabled: true,
        features: ['route', 'distanceMatrix', 'geocode', 'places', 'autocomplete', 'eta'],
      },
    ];

    this.primaryProvider = MapProvider.GOOGLE;
  }

  // ============================================
  // PROVIDER MANAGEMENT
  // ============================================

  setPrimaryProvider(provider: MapProvider): void {
    if (this.providers.has(provider)) {
      this.primaryProvider = provider;
    }
  }

  enableProvider(provider: MapProvider, enabled: boolean): void {
    const config = this.providerConfigs.find(c => c.provider === provider);
    if (config) {
      config.isEnabled = enabled;
    }
  }

  setProviderWeight(provider: MapProvider, weight: number): void {
    const config = this.providerConfigs.find(c => c.provider === provider);
    if (config) {
      config.weight = weight;
    }
  }

  private selectProvider(feature: string): IMapProvider {
    // Filter enabled providers that support the feature
    const eligibleConfigs = this.providerConfigs.filter(
      c => c.isEnabled && c.features.includes(feature)
    );

    if (eligibleConfigs.length === 0) {
      throw new Error(`No provider available for feature: ${feature}`);
    }

    // Weighted random selection
    const totalWeight = eligibleConfigs.reduce((sum, c) => sum + c.weight, 0);
    let random = Math.random() * totalWeight;

    for (const config of eligibleConfigs) {
      random -= config.weight;
      if (random <= 0) {
        return this.providers.get(config.provider)!;
      }
    }

    // Fallback to first eligible
    return this.providers.get(eligibleConfigs[0].provider)!;
  }

  private getProvider(provider?: MapProvider): IMapProvider {
    if (provider && this.providers.has(provider)) {
      return this.providers.get(provider)!;
    }
    return this.providers.get(this.primaryProvider)!;
  }

  // ============================================
  // ROUTING
  // ============================================

  async getRoute(request: RouteRequest, options?: { provider?: MapProvider; useCache?: boolean }): Promise<Route[]> {
    const cacheKey = this.getCacheKey('route', request);

    // Check cache
    if (options?.useCache !== false) {
      const cached = await this.getFromCache(cacheKey);
      if (cached) return cached as Route[];
    }

    const provider = options?.provider
      ? this.getProvider(options.provider)
      : this.selectProvider('route');

    try {
      const routes = await provider.getRoute(request);

      // Cache result
      await this.setCache(cacheKey, routes, CACHE_TTL.route);

      return routes;
    } catch (error: any) {
      // Fallback to another provider
      logger.error({ provider: provider.name, error: error.message }, 'Route error');
      return this.getRouteFallback(request, provider.name);
    }
  }

  private async getRouteFallback(request: RouteRequest, failedProvider: MapProvider): Promise<Route[]> {
    const otherProviders = this.providerConfigs.filter(
      c => c.provider !== failedProvider && c.isEnabled && c.features.includes('route')
    );

    for (const config of otherProviders) {
      try {
        const provider = this.providers.get(config.provider)!;
        logger.debug({ provider: config.provider }, 'Falling back for routing');
        return await provider.getRoute(request);
      } catch (error) {
        continue;
      }
    }

    throw new Error('All route providers failed');
  }

  async getDistanceMatrix(
    request: DistanceMatrixRequest,
    options?: { provider?: MapProvider; useCache?: boolean }
  ): Promise<DistanceMatrixResult[]> {
    const cacheKey = this.getCacheKey('matrix', request);

    if (options?.useCache !== false) {
      const cached = await this.getFromCache(cacheKey);
      if (cached) return cached as DistanceMatrixResult[];
    }

    const provider = options?.provider
      ? this.getProvider(options.provider)
      : this.selectProvider('distanceMatrix');

    const results = await provider.getDistanceMatrix(request);
    await this.setCache(cacheKey, results, CACHE_TTL.distanceMatrix);

    return results;
  }

  async getETA(request: ETARequest, options?: { provider?: MapProvider }): Promise<ETAResult> {
    const cacheKey = this.getCacheKey('eta', request);

    // Short cache for ETA
    const cached = await this.getFromCache(cacheKey);
    if (cached) return cached as ETAResult;

    const provider = options?.provider
      ? this.getProvider(options.provider)
      : this.selectProvider('eta');

    const eta = await provider.getETA(request);
    await this.setCache(cacheKey, eta, CACHE_TTL.eta);

    return eta;
  }

  // ============================================
  // GEOCODING
  // ============================================

  async geocode(request: GeocodeRequest, options?: { provider?: MapProvider }): Promise<GeocodeResult[]> {
    const cacheKey = this.getCacheKey('geocode', request);

    const cached = await this.getFromCache(cacheKey);
    if (cached) return cached as GeocodeResult[];

    const provider = options?.provider
      ? this.getProvider(options.provider)
      : this.selectProvider('geocode');

    const results = await provider.geocode(request);
    await this.setCache(cacheKey, results, CACHE_TTL.geocode);

    return results;
  }

  async reverseGeocode(location: LatLng, options?: { provider?: MapProvider }): Promise<GeocodeResult> {
    const cacheKey = this.getCacheKey('revgeocode', location);

    const cached = await this.getFromCache(cacheKey);
    if (cached) return cached as GeocodeResult;

    const provider = options?.provider
      ? this.getProvider(options.provider)
      : this.selectProvider('geocode');

    const result = await provider.reverseGeocode(location);
    await this.setCache(cacheKey, result, CACHE_TTL.geocode);

    return result;
  }

  // ============================================
  // PLACES
  // ============================================

  async searchPlaces(request: PlaceSearchRequest, options?: { provider?: MapProvider }): Promise<PlaceResult[]> {
    const cacheKey = this.getCacheKey('places', request);

    const cached = await this.getFromCache(cacheKey);
    if (cached) return cached as PlaceResult[];

    const provider = options?.provider
      ? this.getProvider(options.provider)
      : this.selectProvider('places');

    const results = await provider.searchPlaces(request);
    await this.setCache(cacheKey, results, CACHE_TTL.places);

    return results;
  }

  async getPlaceDetails(placeId: string, options?: { provider?: MapProvider }): Promise<PlaceResult> {
    const cacheKey = `place:${placeId}`;

    const cached = await this.getFromCache(cacheKey);
    if (cached) return cached as PlaceResult;

    const provider = options?.provider
      ? this.getProvider(options.provider)
      : this.selectProvider('places');

    const result = await provider.getPlaceDetails(placeId);
    await this.setCache(cacheKey, result, CACHE_TTL.places);

    return result;
  }

  async autocomplete(request: AutocompleteRequest, options?: { provider?: MapProvider }): Promise<AutocompletePrediction[]> {
    // Shorter cache for autocomplete to remain responsive
    const cacheKey = this.getCacheKey('autocomplete', {
      input: request.input,
      location: request.location,
    });

    const cached = await this.getFromCache(cacheKey);
    if (cached) return cached as AutocompletePrediction[];

    const provider = options?.provider
      ? this.getProvider(options.provider)
      : this.selectProvider('autocomplete');

    const results = await provider.autocomplete(request);
    await this.setCache(cacheKey, results, CACHE_TTL.autocomplete);

    return results;
  }

  // ============================================
  // TRAFFIC
  // ============================================

  async getTraffic(request: TrafficRequest, options?: { provider?: MapProvider }): Promise<TrafficResult> {
    const cacheKey = this.getCacheKey('traffic', request);

    const cached = await this.getFromCache(cacheKey);
    if (cached) return cached as TrafficResult;

    const provider = options?.provider
      ? this.getProvider(options.provider)
      : this.selectProvider('traffic');

    const result = await provider.getTraffic(request);
    await this.setCache(cacheKey, result, CACHE_TTL.traffic);

    return result;
  }

  // ============================================
  // BATCH OPERATIONS
  // ============================================

  async batchGeocode(addresses: string[]): Promise<GeocodeResult[]> {
    const results: GeocodeResult[] = [];

    // Process in parallel with rate limiting
    const batchSize = 10;
    for (let i = 0; i < addresses.length; i += batchSize) {
      const batch = addresses.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(address => this.geocode({ address }).then(r => r[0]).catch(() => null))
      );
      results.push(...batchResults.filter(r => r !== null) as GeocodeResult[]);
    }

    return results;
  }

  async batchReverseGeocode(locations: LatLng[]): Promise<GeocodeResult[]> {
    const results: GeocodeResult[] = [];

    const batchSize = 10;
    for (let i = 0; i < locations.length; i += batchSize) {
      const batch = locations.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(location => this.reverseGeocode(location).catch(() => null))
      );
      results.push(...batchResults.filter(r => r !== null) as GeocodeResult[]);
    }

    return results;
  }

  // ============================================
  // HEALTH CHECKS
  // ============================================

  async checkProvidersHealth(): Promise<{
    providers: Array<{
      name: MapProvider;
      isEnabled: boolean;
      weight: number;
      features: string[];
      isHealthy: boolean;
      responseTime?: number;
      lastChecked: string;
    }>;
    primaryProvider: MapProvider;
    overallHealth: 'healthy' | 'degraded' | 'unhealthy';
  }> {
    const providerStatus = await Promise.all(
      this.providerConfigs.map(async config => {
        const startTime = Date.now();
        let isHealthy = true;
        let responseTime = 0;

        try {
          // Simple health check with a common address
          await this.geocode(
            { address: 'Lagos, Nigeria' },
            { provider: config.provider }
          );
          responseTime = Date.now() - startTime;
        } catch (error) {
          isHealthy = false;
          responseTime = Date.now() - startTime;
        }

        return {
          name: config.provider,
          isEnabled: config.isEnabled,
          weight: config.weight,
          features: config.features,
          isHealthy,
          responseTime,
          lastChecked: new Date().toISOString(),
        };
      })
    );

    // Calculate overall health
    const healthyCount = providerStatus.filter(p => p.isHealthy && p.isEnabled).length;
    const enabledCount = providerStatus.filter(p => p.isEnabled).length;

    let overallHealth: 'healthy' | 'degraded' | 'unhealthy';
    if (healthyCount === enabledCount) {
      overallHealth = 'healthy';
    } else if (healthyCount > 0) {
      overallHealth = 'degraded';
    } else {
      overallHealth = 'unhealthy';
    }

    return {
      providers: providerStatus,
      primaryProvider: this.primaryProvider,
      overallHealth,
    };
  }

  async getProviderStatus(): Promise<{
    providers: Array<{
      name: MapProvider;
      isEnabled: boolean;
      weight: number;
      features: string[];
      isHealthy: boolean;
    }>;
    primaryProvider: MapProvider;
  }> {
    const health = await this.checkProvidersHealth();
    return {
      providers: health.providers.map(p => ({
        name: p.name,
        isEnabled: p.isEnabled,
        weight: p.weight,
        features: p.features,
        isHealthy: p.isHealthy,
      })),
      primaryProvider: health.primaryProvider,
    };
  }

  // ============================================
  // CACHING HELPERS
  // ============================================

  private getCacheKey(prefix: string, data: any): string {
    const hash = JSON.stringify(data)
      .split('')
      .reduce((a, b) => ((a << 5) - a + b.charCodeAt(0)) | 0, 0);
    return `maps:${prefix}:${Math.abs(hash)}`;
  }

  private async getFromCache(key: string): Promise<any | null> {
    try {
      const cached = await redis.get(key);
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  }

  private async setCache(key: string, data: any, ttl: number): Promise<void> {
    try {
      await redis.setex(key, ttl, JSON.stringify(data));
    } catch (error) {
      logger.error({ error }, 'Cache set error');
    }
  }
}

export const mapsService = new MapsService();
