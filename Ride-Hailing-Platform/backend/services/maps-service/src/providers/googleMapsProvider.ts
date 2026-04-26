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

export class GoogleMapsProvider implements IMapProvider {
  name = MapProvider.GOOGLE;
  private apiKey: string;
  private baseUrl = 'https://maps.googleapis.com/maps/api';

  constructor(apiKey?: string) {
    this.apiKey = apiKey || process.env.GOOGLE_MAPS_API_KEY || '';
  }

  async getRoute(request: RouteRequest): Promise<Route[]> {
    const params: any = {
      origin: `${request.origin.lat},${request.origin.lng}`,
      destination: `${request.destination.lat},${request.destination.lng}`,
      mode: this.getTravelMode(request.mode),
      key: this.apiKey,
      alternatives: request.alternatives,
    };

    if (request.waypoints && request.waypoints.length > 0) {
      const waypointsStr = request.waypoints
        .map(wp => `${wp.lat},${wp.lng}`)
        .join('|');
      params.waypoints = request.optimizeWaypoints
        ? `optimize:true|${waypointsStr}`
        : waypointsStr;
    }

    if (request.departureTime) {
      params.departure_time = Math.floor(request.departureTime.getTime() / 1000);
    }

    if (request.avoidTolls) params.avoid = 'tolls';
    if (request.avoidHighways) params.avoid = (params.avoid ? params.avoid + '|' : '') + 'highways';

    const response = await axios.get(`${this.baseUrl}/directions/json`, { params });

    if (response.data.status !== 'OK') {
      throw new Error(`Google Maps API error: ${response.data.status}`);
    }

    return response.data.routes.map((route: any) => ({
      distance: route.legs.reduce((sum: number, leg: any) => sum + leg.distance.value, 0),
      duration: route.legs.reduce((sum: number, leg: any) => sum + leg.duration.value, 0),
      durationInTraffic: route.legs[0]?.duration_in_traffic?.value,
      polyline: route.overview_polyline.points,
      steps: route.legs[0]?.steps?.map((step: any) => ({
        distance: step.distance.value,
        duration: step.duration.value,
        instruction: step.html_instructions.replace(/<[^>]*>/g, ''),
        maneuver: step.maneuver,
        startLocation: { lat: step.start_location.lat, lng: step.start_location.lng },
        endLocation: { lat: step.end_location.lat, lng: step.end_location.lng },
      })),
      bounds: {
        northeast: route.bounds.northeast,
        southwest: route.bounds.southwest,
      },
      warnings: route.warnings,
    }));
  }

  async getDistanceMatrix(request: DistanceMatrixRequest): Promise<DistanceMatrixResult[]> {
    const origins = request.origins.map(o => `${o.lat},${o.lng}`).join('|');
    const destinations = request.destinations.map(d => `${d.lat},${d.lng}`).join('|');

    const params: any = {
      origins,
      destinations,
      mode: this.getTravelMode(request.mode),
      key: this.apiKey,
    };

    if (request.departureTime) {
      params.departure_time = Math.floor(request.departureTime.getTime() / 1000);
    }

    const response = await axios.get(`${this.baseUrl}/distancematrix/json`, { params });

    if (response.data.status !== 'OK') {
      throw new Error(`Google Maps API error: ${response.data.status}`);
    }

    const results: DistanceMatrixResult[] = [];

    response.data.rows.forEach((row: any, originIdx: number) => {
      row.elements.forEach((element: any, destIdx: number) => {
        if (element.status === 'OK') {
          results.push({
            origin: request.origins[originIdx],
            destination: request.destinations[destIdx],
            distance: element.distance.value,
            duration: element.duration.value,
            durationInTraffic: element.duration_in_traffic?.value,
          });
        }
      });
    });

    return results;
  }

  async getETA(request: ETARequest): Promise<ETAResult> {
    const routes = await this.getRoute({
      origin: request.origin,
      destination: request.destination,
      mode: request.mode,
      departureTime: request.departureTime || new Date(),
    });

    const route = routes[0];
    const durationSeconds = route.durationInTraffic || route.duration;
    const arrivalTime = new Date(Date.now() + durationSeconds * 1000);

    return {
      duration: route.duration,
      durationInTraffic: route.durationInTraffic,
      arrivalTime,
      distance: route.distance,
      trafficCondition: this.calculateTrafficCondition(route.duration, route.durationInTraffic),
    };
  }

  async geocode(request: GeocodeRequest): Promise<GeocodeResult[]> {
    const params: any = { key: this.apiKey };

    if (request.address) {
      params.address = request.address;
    } else if (request.location) {
      params.latlng = `${request.location.lat},${request.location.lng}`;
    }

    if (request.language) params.language = request.language;
    if (request.region) params.region = request.region;

    const response = await axios.get(`${this.baseUrl}/geocode/json`, { params });

    if (response.data.status !== 'OK' && response.data.status !== 'ZERO_RESULTS') {
      throw new Error(`Google Maps API error: ${response.data.status}`);
    }

    return response.data.results.map((result: any) => ({
      formattedAddress: result.formatted_address,
      location: {
        lat: result.geometry.location.lat,
        lng: result.geometry.location.lng,
      },
      placeId: result.place_id,
      types: result.types,
      addressComponents: result.address_components?.map((comp: any) => ({
        longName: comp.long_name,
        shortName: comp.short_name,
        types: comp.types,
      })),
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
    const params: any = { key: this.apiKey };

    if (request.query) {
      params.query = request.query;
    }
    if (request.location) {
      params.location = `${request.location.lat},${request.location.lng}`;
    }
    if (request.radius) params.radius = request.radius;
    if (request.type) params.type = request.type;
    if (request.language) params.language = request.language;

    const endpoint = request.query ? 'textsearch' : 'nearbysearch';
    const response = await axios.get(`${this.baseUrl}/place/${endpoint}/json`, { params });

    if (response.data.status !== 'OK' && response.data.status !== 'ZERO_RESULTS') {
      throw new Error(`Google Maps API error: ${response.data.status}`);
    }

    return response.data.results.map((place: any) => ({
      placeId: place.place_id,
      name: place.name,
      address: place.formatted_address || place.vicinity,
      location: {
        lat: place.geometry.location.lat,
        lng: place.geometry.location.lng,
      },
      types: place.types,
      rating: place.rating,
      priceLevel: place.price_level,
      openNow: place.opening_hours?.open_now,
      photos: place.photos?.map((p: any) => p.photo_reference),
    }));
  }

  async getPlaceDetails(placeId: string): Promise<PlaceResult> {
    const params = {
      place_id: placeId,
      key: this.apiKey,
      fields: 'name,formatted_address,geometry,types,rating,price_level,opening_hours,photos',
    };

    const response = await axios.get(`${this.baseUrl}/place/details/json`, { params });

    if (response.data.status !== 'OK') {
      throw new Error(`Google Maps API error: ${response.data.status}`);
    }

    const place = response.data.result;
    return {
      placeId,
      name: place.name,
      address: place.formatted_address,
      location: {
        lat: place.geometry.location.lat,
        lng: place.geometry.location.lng,
      },
      types: place.types,
      rating: place.rating,
      priceLevel: place.price_level,
      openNow: place.opening_hours?.open_now,
      photos: place.photos?.map((p: any) => p.photo_reference),
    };
  }

  async autocomplete(request: AutocompleteRequest): Promise<AutocompletePrediction[]> {
    const params: any = {
      input: request.input,
      key: this.apiKey,
    };

    if (request.location) {
      params.location = `${request.location.lat},${request.location.lng}`;
    }
    if (request.radius) params.radius = request.radius;
    if (request.sessionToken) params.sessiontoken = request.sessionToken;
    if (request.types) params.types = request.types.join('|');
    if (request.language) params.language = request.language;

    const response = await axios.get(`${this.baseUrl}/place/autocomplete/json`, { params });

    if (response.data.status !== 'OK' && response.data.status !== 'ZERO_RESULTS') {
      throw new Error(`Google Maps API error: ${response.data.status}`);
    }

    return response.data.predictions.map((pred: any) => ({
      placeId: pred.place_id,
      description: pred.description,
      mainText: pred.structured_formatting.main_text,
      secondaryText: pred.structured_formatting.secondary_text,
      types: pred.types,
      distanceMeters: pred.distance_meters,
    }));
  }

  async getTraffic(request: TrafficRequest): Promise<TrafficResult> {
    // Google doesn't have a direct traffic API, use Roads API or estimate from directions
    const eta = await this.getETA({
      origin: request.location,
      destination: {
        lat: request.location.lat + 0.01,
        lng: request.location.lng,
      },
    });

    return {
      location: request.location,
      condition: eta.trafficCondition || TrafficCondition.UNKNOWN,
    };
  }

  private getTravelMode(mode?: TravelMode): string {
    const modeMap: Record<TravelMode, string> = {
      [TravelMode.DRIVING]: 'driving',
      [TravelMode.WALKING]: 'walking',
      [TravelMode.BICYCLING]: 'bicycling',
      [TravelMode.TRANSIT]: 'transit',
    };
    return modeMap[mode || TravelMode.DRIVING];
  }

  private calculateTrafficCondition(normalDuration: number, trafficDuration?: number): TrafficCondition {
    if (!trafficDuration) return TrafficCondition.UNKNOWN;

    const ratio = trafficDuration / normalDuration;
    if (ratio <= 1.1) return TrafficCondition.FREE_FLOW;
    if (ratio <= 1.3) return TrafficCondition.LIGHT;
    if (ratio <= 1.6) return TrafficCondition.MODERATE;
    if (ratio <= 2.0) return TrafficCondition.HEAVY;
    return TrafficCondition.BLOCKED;
  }
}
