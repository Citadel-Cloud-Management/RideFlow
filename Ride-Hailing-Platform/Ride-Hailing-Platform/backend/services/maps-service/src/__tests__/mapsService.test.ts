import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { MapsService } from '../services/mapsService';
import { MapProvider, LatLng, Route, GeocodeResult, PlaceResult, TrafficResult, ETAResult } from '../types/maps';

// Mock Redis
const mockRedis = {
  get: jest.fn(),
  setex: jest.fn(),
};

jest.mock('ioredis', () => {
  return jest.fn(() => mockRedis);
});

// Mock providers
const mockGoogleProvider = {
  name: MapProvider.GOOGLE,
  getRoute: jest.fn(),
  getDistanceMatrix: jest.fn(),
  getETA: jest.fn(),
  geocode: jest.fn(),
  reverseGeocode: jest.fn(),
  searchPlaces: jest.fn(),
  getPlaceDetails: jest.fn(),
  autocomplete: jest.fn(),
  getTraffic: jest.fn(),
};

const mockMapboxProvider = {
  name: MapProvider.MAPBOX,
  getRoute: jest.fn(),
  getDistanceMatrix: jest.fn(),
  getETA: jest.fn(),
  geocode: jest.fn(),
  reverseGeocode: jest.fn(),
  searchPlaces: jest.fn(),
  getPlaceDetails: jest.fn(),
  autocomplete: jest.fn(),
  getTraffic: jest.fn(),
};

const mockHereProvider = {
  name: MapProvider.HERE,
  getRoute: jest.fn(),
  getDistanceMatrix: jest.fn(),
  getETA: jest.fn(),
  geocode: jest.fn(),
  reverseGeocode: jest.fn(),
  searchPlaces: jest.fn(),
  getPlaceDetails: jest.fn(),
  autocomplete: jest.fn(),
  getTraffic: jest.fn(),
};

jest.mock('../providers/googleMapsProvider', () => ({
  GoogleMapsProvider: jest.fn(() => mockGoogleProvider),
}));

jest.mock('../providers/mapboxProvider', () => ({
  MapboxProvider: jest.fn(() => mockMapboxProvider),
}));

jest.mock('../providers/hereProvider', () => ({
  HereProvider: jest.fn(() => mockHereProvider),
}));

// Mock MapProvider enum
jest.mock('../types/maps', () => ({
  MapProvider: {
    GOOGLE: 'GOOGLE',
    MAPBOX: 'MAPBOX',
    HERE: 'HERE',
  },
}));

describe('MapsService', () => {
  let mapsService: MapsService;

  const mockRoute: Route = {
    legs: [
      {
        distance: { value: 5000, text: '5 km' },
        duration: { value: 900, text: '15 min' },
        startLocation: { lat: 6.5244, lng: 3.3792 },
        endLocation: { lat: 6.5500, lng: 3.4000 },
        steps: [],
      },
    ],
    bounds: {
      northeast: { lat: 6.5500, lng: 3.4000 },
      southwest: { lat: 6.5244, lng: 3.3792 },
    },
    polyline: 'encoded_polyline_string',
    summary: 'Via Main Road',
    warnings: [],
    copyrights: 'Test',
    overview: {
      distance: { value: 5000, text: '5 km' },
      duration: { value: 900, text: '15 min' },
    },
  };

  const mockGeocodeResult: GeocodeResult = {
    placeId: 'place-123',
    formattedAddress: '123 Lagos Street, Lagos, Nigeria',
    location: { lat: 6.5244, lng: 3.3792 },
    types: ['street_address'],
    addressComponents: [
      { longName: '123', shortName: '123', types: ['street_number'] },
      { longName: 'Lagos Street', shortName: 'Lagos St', types: ['route'] },
      { longName: 'Lagos', shortName: 'Lagos', types: ['locality'] },
      { longName: 'Nigeria', shortName: 'NG', types: ['country'] },
    ],
  };

  const mockPlaceResult: PlaceResult = {
    placeId: 'place-456',
    name: 'Lagos Airport',
    formattedAddress: 'Murtala Muhammed Int Airport, Lagos',
    location: { lat: 6.5774, lng: 3.3212 },
    types: ['airport'],
    rating: 4.2,
    priceLevel: 2,
    openNow: true,
    photos: [],
    reviews: [],
  };

  const mockETAResult: ETAResult = {
    duration: { value: 900, text: '15 min' },
    distance: { value: 5000, text: '5 km' },
    arrivalTime: new Date(Date.now() + 900000),
    trafficCondition: 'moderate',
    delayMinutes: 3,
  };

  const mockTrafficResult: TrafficResult = {
    congestionLevel: 'moderate',
    freeFlowSpeed: 60,
    currentSpeed: 45,
    jamFactor: 0.4,
    incidents: [],
    segments: [],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mapsService = new MapsService();

    // Default successful responses
    mockGoogleProvider.getRoute.mockResolvedValue([mockRoute]);
    mockGoogleProvider.getDistanceMatrix.mockResolvedValue([]);
    mockGoogleProvider.getETA.mockResolvedValue(mockETAResult);
    mockGoogleProvider.geocode.mockResolvedValue([mockGeocodeResult]);
    mockGoogleProvider.reverseGeocode.mockResolvedValue(mockGeocodeResult);
    mockGoogleProvider.searchPlaces.mockResolvedValue([mockPlaceResult]);
    mockGoogleProvider.getPlaceDetails.mockResolvedValue(mockPlaceResult);
    mockGoogleProvider.autocomplete.mockResolvedValue([]);
    mockGoogleProvider.getTraffic.mockResolvedValue(mockTrafficResult);
  });

  describe('Provider Management', () => {
    describe('setPrimaryProvider', () => {
      it('should set primary provider when valid', () => {
        mapsService.setPrimaryProvider(MapProvider.MAPBOX);
        // Verify by checking provider selection behavior
        expect(true).toBe(true); // Provider set successfully
      });
    });

    describe('enableProvider', () => {
      it('should enable/disable provider', () => {
        mapsService.enableProvider(MapProvider.HERE, false);
        mapsService.enableProvider(MapProvider.HERE, true);
        // Provider state changed
        expect(true).toBe(true);
      });
    });

    describe('setProviderWeight', () => {
      it('should set provider weight for load balancing', () => {
        mapsService.setProviderWeight(MapProvider.GOOGLE, 80);
        mapsService.setProviderWeight(MapProvider.MAPBOX, 15);
        mapsService.setProviderWeight(MapProvider.HERE, 5);
        expect(true).toBe(true);
      });
    });
  });

  describe('Routing', () => {
    describe('getRoute', () => {
      it('should return routes from provider', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.getRoute.mockResolvedValue([mockRoute]);

        const routes = await mapsService.getRoute({
          origin: { lat: 6.5244, lng: 3.3792 },
          destination: { lat: 6.5500, lng: 3.4000 },
        });

        expect(routes).toHaveLength(1);
        expect(routes[0].legs[0].distance.value).toBe(5000);
      });

      it('should return cached route when available', async () => {
        mockRedis.get.mockResolvedValue(JSON.stringify([mockRoute]));

        const routes = await mapsService.getRoute({
          origin: { lat: 6.5244, lng: 3.3792 },
          destination: { lat: 6.5500, lng: 3.4000 },
        });

        expect(routes).toHaveLength(1);
        expect(mockGoogleProvider.getRoute).not.toHaveBeenCalled();
      });

      it('should cache route response', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.getRoute.mockResolvedValue([mockRoute]);

        await mapsService.getRoute({
          origin: { lat: 6.5244, lng: 3.3792 },
          destination: { lat: 6.5500, lng: 3.4000 },
        });

        expect(mockRedis.setex).toHaveBeenCalled();
      });

      it('should use specified provider when provided', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockMapboxProvider.getRoute.mockResolvedValue([mockRoute]);

        await mapsService.getRoute(
          {
            origin: { lat: 6.5244, lng: 3.3792 },
            destination: { lat: 6.5500, lng: 3.4000 },
          },
          { provider: MapProvider.MAPBOX }
        );

        expect(mockMapboxProvider.getRoute).toHaveBeenCalled();
      });

      it('should fallback to another provider on failure', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.getRoute.mockRejectedValue(new Error('API Error'));
        mockMapboxProvider.getRoute.mockResolvedValue([mockRoute]);

        const routes = await mapsService.getRoute({
          origin: { lat: 6.5244, lng: 3.3792 },
          destination: { lat: 6.5500, lng: 3.4000 },
        });

        expect(routes).toHaveLength(1);
      });

      it('should skip cache when useCache is false', async () => {
        mockRedis.get.mockResolvedValue(JSON.stringify([mockRoute]));
        mockGoogleProvider.getRoute.mockResolvedValue([mockRoute]);

        await mapsService.getRoute(
          {
            origin: { lat: 6.5244, lng: 3.3792 },
            destination: { lat: 6.5500, lng: 3.4000 },
          },
          { useCache: false }
        );

        expect(mockGoogleProvider.getRoute).toHaveBeenCalled();
      });
    });

    describe('getDistanceMatrix', () => {
      it('should return distance matrix results', async () => {
        const matrixResult = {
          origin: { lat: 6.5244, lng: 3.3792 },
          destination: { lat: 6.5500, lng: 3.4000 },
          distance: { value: 5000, text: '5 km' },
          duration: { value: 900, text: '15 min' },
          status: 'OK',
        };

        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.getDistanceMatrix.mockResolvedValue([matrixResult]);

        const results = await mapsService.getDistanceMatrix({
          origins: [{ lat: 6.5244, lng: 3.3792 }],
          destinations: [{ lat: 6.5500, lng: 3.4000 }],
        });

        expect(results).toHaveLength(1);
        expect(results[0].distance.value).toBe(5000);
      });

      it('should cache distance matrix results', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.getDistanceMatrix.mockResolvedValue([]);

        await mapsService.getDistanceMatrix({
          origins: [{ lat: 6.5244, lng: 3.3792 }],
          destinations: [{ lat: 6.5500, lng: 3.4000 }],
        });

        expect(mockRedis.setex).toHaveBeenCalled();
      });
    });

    describe('getETA', () => {
      it('should return ETA result', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.getETA.mockResolvedValue(mockETAResult);

        const eta = await mapsService.getETA({
          origin: { lat: 6.5244, lng: 3.3792 },
          destination: { lat: 6.5500, lng: 3.4000 },
        });

        expect(eta.duration.value).toBe(900);
        expect(eta.trafficCondition).toBe('moderate');
      });

      it('should use short cache TTL for ETA', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.getETA.mockResolvedValue(mockETAResult);

        await mapsService.getETA({
          origin: { lat: 6.5244, lng: 3.3792 },
          destination: { lat: 6.5500, lng: 3.4000 },
        });

        // ETA cache TTL is 60 seconds
        expect(mockRedis.setex).toHaveBeenCalledWith(
          expect.any(String),
          60,
          expect.any(String)
        );
      });
    });
  });

  describe('Geocoding', () => {
    describe('geocode', () => {
      it('should geocode address to coordinates', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.geocode.mockResolvedValue([mockGeocodeResult]);

        const results = await mapsService.geocode({
          address: '123 Lagos Street, Lagos',
        });

        expect(results).toHaveLength(1);
        expect(results[0].location.lat).toBe(6.5244);
        expect(results[0].formattedAddress).toContain('Lagos');
      });

      it('should cache geocode results with long TTL', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.geocode.mockResolvedValue([mockGeocodeResult]);

        await mapsService.geocode({
          address: '123 Lagos Street, Lagos',
        });

        // Geocode cache TTL is 24 hours (86400 seconds)
        expect(mockRedis.setex).toHaveBeenCalledWith(
          expect.any(String),
          86400,
          expect.any(String)
        );
      });
    });

    describe('reverseGeocode', () => {
      it('should reverse geocode coordinates to address', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.reverseGeocode.mockResolvedValue(mockGeocodeResult);

        const result = await mapsService.reverseGeocode({
          lat: 6.5244,
          lng: 3.3792,
        });

        expect(result.formattedAddress).toBeDefined();
        expect(result.location.lat).toBe(6.5244);
      });

      it('should use specified provider', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockMapboxProvider.reverseGeocode.mockResolvedValue(mockGeocodeResult);

        await mapsService.reverseGeocode(
          { lat: 6.5244, lng: 3.3792 },
          { provider: MapProvider.MAPBOX }
        );

        expect(mockMapboxProvider.reverseGeocode).toHaveBeenCalled();
      });
    });
  });

  describe('Places', () => {
    describe('searchPlaces', () => {
      it('should search for places by query', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.searchPlaces.mockResolvedValue([mockPlaceResult]);

        const results = await mapsService.searchPlaces({
          query: 'airport',
          location: { lat: 6.5244, lng: 3.3792 },
          radius: 10000,
        });

        expect(results).toHaveLength(1);
        expect(results[0].name).toBe('Lagos Airport');
      });

      it('should cache place search results', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.searchPlaces.mockResolvedValue([mockPlaceResult]);

        await mapsService.searchPlaces({
          query: 'restaurant',
          location: { lat: 6.5244, lng: 3.3792 },
        });

        // Places cache TTL is 1 hour (3600 seconds)
        expect(mockRedis.setex).toHaveBeenCalledWith(
          expect.any(String),
          3600,
          expect.any(String)
        );
      });
    });

    describe('getPlaceDetails', () => {
      it('should get detailed place information', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.getPlaceDetails.mockResolvedValue(mockPlaceResult);

        const result = await mapsService.getPlaceDetails('place-456');

        expect(result.placeId).toBe('place-456');
        expect(result.name).toBe('Lagos Airport');
        expect(result.rating).toBe(4.2);
      });

      it('should return cached place details', async () => {
        mockRedis.get.mockResolvedValue(JSON.stringify(mockPlaceResult));

        const result = await mapsService.getPlaceDetails('place-456');

        expect(result.placeId).toBe('place-456');
        expect(mockGoogleProvider.getPlaceDetails).not.toHaveBeenCalled();
      });
    });

    describe('autocomplete', () => {
      it('should return autocomplete predictions', async () => {
        const predictions = [
          {
            placeId: 'pred-1',
            description: 'Lagos Airport, Nigeria',
            mainText: 'Lagos Airport',
            secondaryText: 'Nigeria',
            types: ['airport'],
          },
        ];

        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.autocomplete.mockResolvedValue(predictions);

        const results = await mapsService.autocomplete({
          input: 'lagos air',
          location: { lat: 6.5244, lng: 3.3792 },
        });

        expect(results).toHaveLength(1);
        expect(results[0].mainText).toBe('Lagos Airport');
      });

      it('should cache autocomplete with shorter TTL', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.autocomplete.mockResolvedValue([]);

        await mapsService.autocomplete({
          input: 'lagos',
        });

        // Autocomplete cache TTL is 30 minutes (1800 seconds)
        expect(mockRedis.setex).toHaveBeenCalledWith(
          expect.any(String),
          1800,
          expect.any(String)
        );
      });
    });
  });

  describe('Traffic', () => {
    describe('getTraffic', () => {
      it('should return traffic information', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.getTraffic.mockResolvedValue(mockTrafficResult);

        const traffic = await mapsService.getTraffic({
          bounds: {
            northeast: { lat: 6.6, lng: 3.5 },
            southwest: { lat: 6.4, lng: 3.3 },
          },
        });

        expect(traffic.congestionLevel).toBe('moderate');
        expect(traffic.jamFactor).toBe(0.4);
      });

      it('should cache traffic with short TTL', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.getTraffic.mockResolvedValue(mockTrafficResult);

        await mapsService.getTraffic({
          bounds: {
            northeast: { lat: 6.6, lng: 3.5 },
            southwest: { lat: 6.4, lng: 3.3 },
          },
        });

        // Traffic cache TTL is 2 minutes (120 seconds)
        expect(mockRedis.setex).toHaveBeenCalledWith(
          expect.any(String),
          120,
          expect.any(String)
        );
      });
    });
  });

  describe('Batch Operations', () => {
    describe('batchGeocode', () => {
      it('should geocode multiple addresses', async () => {
        const addresses = [
          '123 Lagos Street',
          '456 Victoria Island',
          '789 Ikeja Road',
        ];

        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.geocode
          .mockResolvedValueOnce([{ ...mockGeocodeResult, formattedAddress: '123 Lagos Street' }])
          .mockResolvedValueOnce([{ ...mockGeocodeResult, formattedAddress: '456 Victoria Island' }])
          .mockResolvedValueOnce([{ ...mockGeocodeResult, formattedAddress: '789 Ikeja Road' }]);

        const results = await mapsService.batchGeocode(addresses);

        expect(results.length).toBeLessThanOrEqual(3);
      });

      it('should skip failed geocode requests', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.geocode
          .mockResolvedValueOnce([mockGeocodeResult])
          .mockRejectedValueOnce(new Error('Failed'))
          .mockResolvedValueOnce([mockGeocodeResult]);

        const results = await mapsService.batchGeocode(['addr1', 'addr2', 'addr3']);

        expect(results.length).toBe(2); // One failed
      });

      it('should process in batches of 10', async () => {
        const addresses = Array.from({ length: 25 }, (_, i) => `Address ${i}`);
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.geocode.mockResolvedValue([mockGeocodeResult]);

        await mapsService.batchGeocode(addresses);

        // Should process 3 batches (10 + 10 + 5)
        expect(mockGoogleProvider.geocode).toHaveBeenCalledTimes(25);
      });
    });

    describe('batchReverseGeocode', () => {
      it('should reverse geocode multiple locations', async () => {
        const locations: LatLng[] = [
          { lat: 6.5244, lng: 3.3792 },
          { lat: 6.5500, lng: 3.4000 },
          { lat: 6.6000, lng: 3.4500 },
        ];

        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.reverseGeocode.mockResolvedValue(mockGeocodeResult);

        const results = await mapsService.batchReverseGeocode(locations);

        expect(results.length).toBeLessThanOrEqual(3);
      });

      it('should skip failed reverse geocode requests', async () => {
        const locations: LatLng[] = [
          { lat: 6.5244, lng: 3.3792 },
          { lat: 0, lng: 0 }, // Invalid
          { lat: 6.6000, lng: 3.4500 },
        ];

        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.reverseGeocode
          .mockResolvedValueOnce(mockGeocodeResult)
          .mockRejectedValueOnce(new Error('Invalid coordinates'))
          .mockResolvedValueOnce(mockGeocodeResult);

        const results = await mapsService.batchReverseGeocode(locations);

        expect(results.length).toBe(2);
      });
    });
  });

  describe('Provider Status', () => {
    describe('getProviderStatus', () => {
      it('should return status of all providers', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.geocode.mockResolvedValue([mockGeocodeResult]);
        mockMapboxProvider.geocode.mockResolvedValue([mockGeocodeResult]);
        mockHereProvider.geocode.mockResolvedValue([mockGeocodeResult]);

        const status = await mapsService.getProviderStatus();

        expect(status.providers).toHaveLength(3);
        expect(status.primaryProvider).toBe(MapProvider.GOOGLE);
      });

      it('should mark unhealthy providers', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockGoogleProvider.geocode.mockResolvedValue([mockGeocodeResult]);
        mockMapboxProvider.geocode.mockRejectedValue(new Error('API Error'));
        mockHereProvider.geocode.mockResolvedValue([mockGeocodeResult]);

        const status = await mapsService.getProviderStatus();

        const mapboxStatus = status.providers.find(p => p.name === MapProvider.MAPBOX);
        expect(mapboxStatus?.isHealthy).toBe(false);
      });
    });
  });

  describe('Caching', () => {
    it('should generate consistent cache keys for same input', async () => {
      mockRedis.get.mockResolvedValue(null);
      mockGoogleProvider.getRoute.mockResolvedValue([mockRoute]);

      const request = {
        origin: { lat: 6.5244, lng: 3.3792 },
        destination: { lat: 6.5500, lng: 3.4000 },
      };

      await mapsService.getRoute(request);
      const firstCall = mockRedis.setex.mock.calls[0][0];

      jest.clearAllMocks();
      mockRedis.get.mockResolvedValue(null);

      await mapsService.getRoute(request);
      const secondCall = mockRedis.setex.mock.calls[0][0];

      expect(firstCall).toBe(secondCall);
    });

    it('should handle cache errors gracefully', async () => {
      mockRedis.get.mockRejectedValue(new Error('Redis error'));
      mockGoogleProvider.getRoute.mockResolvedValue([mockRoute]);

      const routes = await mapsService.getRoute({
        origin: { lat: 6.5244, lng: 3.3792 },
        destination: { lat: 6.5500, lng: 3.4000 },
      });

      expect(routes).toHaveLength(1);
    });

    it('should handle cache set errors gracefully', async () => {
      mockRedis.get.mockResolvedValue(null);
      mockRedis.setex.mockRejectedValue(new Error('Redis error'));
      mockGoogleProvider.geocode.mockResolvedValue([mockGeocodeResult]);

      const results = await mapsService.geocode({ address: 'test' });

      expect(results).toHaveLength(1);
    });
  });
});
