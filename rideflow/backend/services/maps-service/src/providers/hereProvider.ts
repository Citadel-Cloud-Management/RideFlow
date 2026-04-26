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

export class HereProvider implements IMapProvider {
  name = MapProvider.HERE;
  private apiKey: string;

  constructor(apiKey?: string) {
    this.apiKey = apiKey || process.env.HERE_API_KEY || '';
  }

  async getRoute(request: RouteRequest): Promise<Route[]> {
    const transportMode = this.getTransportMode(request.mode);

    let via = '';
    if (request.waypoints && request.waypoints.length > 0) {
      via = request.waypoints.map(wp => `&via=${wp.lat},${wp.lng}`).join('');
    }

    const params: any = {
      apiKey: this.apiKey,
      origin: `${request.origin.lat},${request.origin.lng}`,
      destination: `${request.destination.lat},${request.destination.lng}`,
      transportMode,
      return: 'polyline,summary,actions,instructions',
      alternatives: request.alternatives ? 3 : 0,
    };

    if (request.departureTime) {
      params.departureTime = request.departureTime.toISOString();
    }

    const avoidFeatures: string[] = [];
    if (request.avoidTolls) avoidFeatures.push('tollRoad');
    if (request.avoidHighways) avoidFeatures.push('controlledAccessHighway');
    if (avoidFeatures.length > 0) {
      params['avoid[features]'] = avoidFeatures.join(',');
    }

    const response = await axios.get(
      `https://router.hereapi.com/v8/routes${via}`,
      { params }
    );

    return response.data.routes.map((route: any) => {
      const section = route.sections[0];
      return {
        distance: section.summary.length,
        duration: section.summary.duration,
        durationInTraffic: section.summary.baseDuration !== section.summary.duration
          ? section.summary.duration
          : undefined,
        polyline: section.polyline,
        steps: section.actions?.map((action: any) => ({
          distance: action.length,
          duration: action.duration,
          instruction: action.instruction,
          maneuver: action.action,
          startLocation: { lat: 0, lng: 0 },
          endLocation: { lat: 0, lng: 0 },
        })),
      };
    });
  }

  async getDistanceMatrix(request: DistanceMatrixRequest): Promise<DistanceMatrixResult[]> {
    const results: DistanceMatrixResult[] = [];

    // HERE Matrix API
    const origins = request.origins.map((o, i) => ({
      lat: o.lat,
      lng: o.lng,
    }));
    const destinations = request.destinations.map((d, i) => ({
      lat: d.lat,
      lng: d.lng,
    }));

    const body = {
      origins: origins.map(o => ({ lat: o.lat, lng: o.lng })),
      destinations: destinations.map(d => ({ lat: d.lat, lng: d.lng })),
      regionDefinition: {
        type: 'autoCircle',
      },
      matrixAttributes: ['travelTimes', 'distances'],
    };

    const response = await axios.post(
      `https://matrix.router.hereapi.com/v8/matrix?apiKey=${this.apiKey}&async=false`,
      body,
      { headers: { 'Content-Type': 'application/json' } }
    );

    const matrix = response.data.matrix;

    for (let i = 0; i < request.origins.length; i++) {
      for (let j = 0; j < request.destinations.length; j++) {
        const idx = i * request.destinations.length + j;
        results.push({
          origin: request.origins[i],
          destination: request.destinations[j],
          distance: matrix.distances[idx],
          duration: matrix.travelTimes[idx],
        });
      }
    }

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
      durationInTraffic: route.durationInTraffic,
      arrivalTime,
      distance: route.distance,
    };
  }

  async geocode(request: GeocodeRequest): Promise<GeocodeResult[]> {
    const params: any = { apiKey: this.apiKey };

    if (request.address) {
      params.q = request.address;
    } else if (request.location) {
      params.at = `${request.location.lat},${request.location.lng}`;
    }

    if (request.language) params.lang = request.language;

    const endpoint = request.location ? 'revgeocode' : 'geocode';
    const response = await axios.get(
      `https://${endpoint}.search.hereapi.com/v1/${endpoint}`,
      { params }
    );

    return response.data.items.map((item: any) => ({
      formattedAddress: item.address.label,
      location: {
        lat: item.position.lat,
        lng: item.position.lng,
      },
      placeId: item.id,
      types: [item.resultType],
      addressComponents: [
        { longName: item.address.street || '', shortName: item.address.street || '', types: ['route'] },
        { longName: item.address.city || '', shortName: item.address.city || '', types: ['locality'] },
        { longName: item.address.state || '', shortName: item.address.stateCode || '', types: ['administrative_area_level_1'] },
        { longName: item.address.country || '', shortName: item.address.countryCode || '', types: ['country'] },
        { longName: item.address.postalCode || '', shortName: item.address.postalCode || '', types: ['postal_code'] },
      ].filter(c => c.longName),
    }));
  }

  async reverseGeocode(location: LatLng): Promise<GeocodeResult> {
    const results = await this.geocode({ location });
    if (results.length === 0) {
      throw new Error('No results found');
    }
    return results[0];
  }

  async searchPlaces(request: PlaceSearchRequest): Promise<PlaceResult[]> {
    const params: any = {
      apiKey: this.apiKey,
      limit: 20,
    };

    if (request.query) params.q = request.query;
    if (request.location) params.at = `${request.location.lat},${request.location.lng}`;
    if (request.radius) params.in = `circle:${request.location?.lat},${request.location?.lng};r=${request.radius}`;
    if (request.language) params.lang = request.language;

    const response = await axios.get(
      'https://discover.search.hereapi.com/v1/discover',
      { params }
    );

    return response.data.items.map((item: any) => ({
      placeId: item.id,
      name: item.title,
      address: item.address.label,
      location: {
        lat: item.position.lat,
        lng: item.position.lng,
      },
      types: item.categories?.map((c: any) => c.id) || [],
    }));
  }

  async getPlaceDetails(placeId: string): Promise<PlaceResult> {
    const params = {
      apiKey: this.apiKey,
      id: placeId,
    };

    const response = await axios.get(
      'https://lookup.search.hereapi.com/v1/lookup',
      { params }
    );

    const item = response.data;
    return {
      placeId: item.id,
      name: item.title,
      address: item.address.label,
      location: {
        lat: item.position.lat,
        lng: item.position.lng,
      },
      types: item.categories?.map((c: any) => c.id) || [],
    };
  }

  async autocomplete(request: AutocompleteRequest): Promise<AutocompletePrediction[]> {
    const params: any = {
      apiKey: this.apiKey,
      q: request.input,
      limit: 5,
    };

    if (request.location) params.at = `${request.location.lat},${request.location.lng}`;
    if (request.language) params.lang = request.language;

    const response = await axios.get(
      'https://autosuggest.search.hereapi.com/v1/autosuggest',
      { params }
    );

    return response.data.items.map((item: any) => ({
      placeId: item.id,
      description: item.address?.label || item.title,
      mainText: item.title,
      secondaryText: item.address?.city || '',
      types: [item.resultType],
      distanceMeters: item.distance,
    }));
  }

  async getTraffic(request: TrafficRequest): Promise<TrafficResult> {
    const params = {
      apiKey: this.apiKey,
      in: `circle:${request.location.lat},${request.location.lng};r=${request.radius || 1000}`,
    };

    const response = await axios.get(
      'https://traffic.ls.hereapi.com/traffic/6.3/flow.json',
      { params }
    );

    // Process traffic flow data
    let congestionLevel = 0;
    const flows = response.data.RWS?.[0]?.RW || [];

    if (flows.length > 0) {
      const avgSpeed = flows.reduce((sum: number, rw: any) => {
        const fi = rw.FIS?.[0]?.FI?.[0];
        return sum + (fi?.CF?.[0]?.SU || 0);
      }, 0) / flows.length;

      const freeFlow = flows.reduce((sum: number, rw: any) => {
        const fi = rw.FIS?.[0]?.FI?.[0];
        return sum + (fi?.CF?.[0]?.FF || 0);
      }, 0) / flows.length;

      if (freeFlow > 0) {
        congestionLevel = Math.round((1 - avgSpeed / freeFlow) * 100);
      }
    }

    return {
      location: request.location,
      condition: this.getCongestionCondition(congestionLevel),
      congestionLevel,
    };
  }

  private getTransportMode(mode?: TravelMode): string {
    const modeMap: Record<TravelMode, string> = {
      [TravelMode.DRIVING]: 'car',
      [TravelMode.WALKING]: 'pedestrian',
      [TravelMode.BICYCLING]: 'bicycle',
      [TravelMode.TRANSIT]: 'publicTransport',
    };
    return modeMap[mode || TravelMode.DRIVING];
  }

  private getCongestionCondition(level: number): TrafficCondition {
    if (level <= 10) return TrafficCondition.FREE_FLOW;
    if (level <= 30) return TrafficCondition.LIGHT;
    if (level <= 50) return TrafficCondition.MODERATE;
    if (level <= 80) return TrafficCondition.HEAVY;
    return TrafficCondition.BLOCKED;
  }
}
