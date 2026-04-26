import axios from 'axios';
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
  TrafficCondition,
  TravelMode,
} from '../types/maps';

export class MapboxProvider implements IMapProvider {
  name = MapProvider.MAPBOX;
  private accessToken: string;
  private baseUrl = 'https://api.mapbox.com';

  constructor(accessToken?: string) {
    this.accessToken = accessToken || process.env.MAPBOX_ACCESS_TOKEN || '';
  }

  async getRoute(request: RouteRequest): Promise<Route[]> {
    const profile = this.getProfile(request.mode);
    let coordinates = `${request.origin.lng},${request.origin.lat}`;

    if (request.waypoints) {
      for (const wp of request.waypoints) {
        coordinates += `;${wp.lng},${wp.lat}`;
      }
    }

    coordinates += `;${request.destination.lng},${request.destination.lat}`;

    const params: any = {
      access_token: this.accessToken,
      geometries: 'polyline',
      overview: 'full',
      steps: true,
      alternatives: request.alternatives,
      annotations: 'duration,distance,congestion',
    };

    if (request.departureTime) {
      params.depart_at = request.departureTime.toISOString();
    }

    const excludeParams: string[] = [];
    if (request.avoidTolls) excludeParams.push('toll');
    if (request.avoidHighways) excludeParams.push('motorway');
    if (excludeParams.length > 0) {
      params.exclude = excludeParams.join(',');
    }

    const response = await axios.get(
      `${this.baseUrl}/directions/v5/mapbox/${profile}/${coordinates}`,
      { params }
    );

    if (response.data.code !== 'Ok') {
      throw new Error(`Mapbox API error: ${response.data.code}`);
    }

    return response.data.routes.map((route: any) => ({
      distance: route.distance,
      duration: route.duration,
      polyline: route.geometry,
      steps: route.legs[0]?.steps?.map((step: any) => ({
        distance: step.distance,
        duration: step.duration,
        instruction: step.maneuver.instruction,
        maneuver: step.maneuver.type,
        startLocation: {
          lng: step.maneuver.location[0],
          lat: step.maneuver.location[1],
        },
        endLocation: {
          lng: step.maneuver.location[0],
          lat: step.maneuver.location[1],
        },
      })),
      warnings: [],
    }));
  }

  async getDistanceMatrix(request: DistanceMatrixRequest): Promise<DistanceMatrixResult[]> {
    const profile = this.getProfile(request.mode);
    const allPoints = [...request.origins, ...request.destinations];
    const coordinates = allPoints.map(p => `${p.lng},${p.lat}`).join(';');

    const sources = request.origins.map((_, i) => i).join(';');
    const destinations = request.destinations.map((_, i) => i + request.origins.length).join(';');

    const params = {
      access_token: this.accessToken,
      sources,
      destinations,
      annotations: 'duration,distance',
    };

    const response = await axios.get(
      `${this.baseUrl}/directions-matrix/v1/mapbox/${profile}/${coordinates}`,
      { params }
    );

    if (response.data.code !== 'Ok') {
      throw new Error(`Mapbox API error: ${response.data.code}`);
    }

    const results: DistanceMatrixResult[] = [];

    response.data.durations.forEach((row: number[], originIdx: number) => {
      row.forEach((duration: number, destIdx: number) => {
        results.push({
          origin: request.origins[originIdx],
          destination: request.destinations[destIdx],
          distance: response.data.distances[originIdx][destIdx],
          duration,
        });
      });
    });

    return results;
  }

  async getETA(request: ETARequest): Promise<ETAResult> {
    const routes = await this.getRoute({
      origin: request.origin,
      destination: request.destination,
      mode: request.mode,
      departureTime: request.departureTime,
    });

    const route = routes[0];
    const arrivalTime = new Date(Date.now() + route.duration * 1000);

    return {
      duration: route.duration,
      arrivalTime,
      distance: route.distance,
    };
  }

  async geocode(request: GeocodeRequest): Promise<GeocodeResult[]> {
    let endpoint: string;
    let searchText: string;

    if (request.address) {
      endpoint = 'mapbox.places';
      searchText = encodeURIComponent(request.address);
    } else if (request.location) {
      // Reverse geocode
      endpoint = 'mapbox.places';
      searchText = `${request.location.lng},${request.location.lat}`;
    } else {
      throw new Error('Either address or location is required');
    }

    const params: any = {
      access_token: this.accessToken,
      limit: 5,
    };

    if (request.language) params.language = request.language;

    const response = await axios.get(
      `${this.baseUrl}/geocoding/v5/${endpoint}/${searchText}.json`,
      { params }
    );

    return response.data.features.map((feature: any) => ({
      formattedAddress: feature.place_name,
      location: {
        lng: feature.center[0],
        lat: feature.center[1],
      },
      placeId: feature.id,
      types: feature.place_type,
    }));
  }

  async reverseGeocode(location: LatLng): Promise<GeocodeResult> {
    const results = await this.geocode({ location });
    if (results.length === 0) {
      throw new Error('No results found for reverse geocoding');
    }
    return results[0];
  }

  async searchPlaces(request: PlaceSearchRequest): Promise<PlaceResult[]> {
    const searchText = request.query || '';

    const params: any = {
      access_token: this.accessToken,
      limit: 10,
    };

    if (request.location) {
      params.proximity = `${request.location.lng},${request.location.lat}`;
    }
    if (request.type) params.types = request.type;
    if (request.language) params.language = request.language;

    const response = await axios.get(
      `${this.baseUrl}/geocoding/v5/mapbox.places/${encodeURIComponent(searchText)}.json`,
      { params }
    );

    return response.data.features.map((feature: any) => ({
      placeId: feature.id,
      name: feature.text,
      address: feature.place_name,
      location: {
        lng: feature.center[0],
        lat: feature.center[1],
      },
      types: feature.place_type,
    }));
  }

  async getPlaceDetails(placeId: string): Promise<PlaceResult> {
    // Mapbox doesn't have a separate place details API
    // Return basic info from the place ID (which contains coordinates)
    const parts = placeId.split('.');
    const coords = parts[parts.length - 1]?.split(',');

    if (coords && coords.length === 2) {
      const location = {
        lng: parseFloat(coords[0]),
        lat: parseFloat(coords[1]),
      };
      const geocodeResult = await this.reverseGeocode(location);

      return {
        placeId,
        name: geocodeResult.formattedAddress.split(',')[0],
        address: geocodeResult.formattedAddress,
        location: geocodeResult.location,
        types: geocodeResult.types,
      };
    }

    throw new Error('Invalid place ID');
  }

  async autocomplete(request: AutocompleteRequest): Promise<AutocompletePrediction[]> {
    const params: any = {
      access_token: this.accessToken,
      limit: 5,
      autocomplete: true,
    };

    if (request.location) {
      params.proximity = `${request.location.lng},${request.location.lat}`;
    }
    if (request.types) params.types = request.types.join(',');
    if (request.language) params.language = request.language;
    if (request.sessionToken) params.session_token = request.sessionToken;

    const response = await axios.get(
      `${this.baseUrl}/geocoding/v5/mapbox.places/${encodeURIComponent(request.input)}.json`,
      { params }
    );

    return response.data.features.map((feature: any) => ({
      placeId: feature.id,
      description: feature.place_name,
      mainText: feature.text,
      secondaryText: feature.context?.map((c: any) => c.text).join(', ') || '',
      types: feature.place_type,
    }));
  }

  async getTraffic(request: TrafficRequest): Promise<TrafficResult> {
    // Mapbox Traffic API (requires additional subscription)
    // Using a simplified approach based on routing
    return {
      location: request.location,
      condition: TrafficCondition.UNKNOWN,
    };
  }

  private getProfile(mode?: TravelMode): string {
    const profileMap: Record<TravelMode, string> = {
      [TravelMode.DRIVING]: 'driving-traffic',
      [TravelMode.WALKING]: 'walking',
      [TravelMode.BICYCLING]: 'cycling',
      [TravelMode.TRANSIT]: 'driving', // Mapbox doesn't have transit
    };
    return profileMap[mode || TravelMode.DRIVING];
  }
}
