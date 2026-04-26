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

/**
 * OpenStreetMap Provider
 * - Uses Nominatim for geocoding
 * - Uses OSRM (Open Source Routing Machine) for routing
 * - Free and open source alternative to commercial providers
 * - Acts as fallback when Google/Mapbox quota exceeded
 */
export class OsmProvider implements IMapProvider {
  name = MapProvider.OSM;
  private nominatimUrl: string;
  private osrmUrl: string;

  constructor(
    nominatimUrl?: string,
    osrmUrl?: string
  ) {
    this.nominatimUrl = nominatimUrl || process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
    this.osrmUrl = osrmUrl || process.env.OSRM_URL || 'https://router.project-osrm.org';
  }

  // ============================================
  // ROUTING METHODS
  // ============================================

  async getRoute(request: RouteRequest): Promise<Route[]> {
    const mode = this.mapTravelMode(request.mode);

    // Build waypoints array
    const coordinates = [
      [request.origin.lng, request.origin.lat],
      ...(request.waypoints?.map(wp => [wp.lng, wp.lat]) || []),
      [request.destination.lng, request.destination.lat],
    ];

    const coordinatesStr = coordinates.map(c => c.join(',')).join(';');

    const params: any = {
      overview: 'full',
      geometries: 'polyline',
      steps: true,
      annotations: 'true',
    };

    if (request.alternatives) {
      params.alternatives = 'true';
    }

    const url = `${this.osrmUrl}/route/v1/${mode}/${coordinatesStr}`;

    try {
      const response = await axios.get(url, {
        params,
        headers: {
          'User-Agent': 'RideFlow-Maps-Service/1.0',
        },
      });

      if (response.data.code !== 'Ok') {
        throw new Error(`OSRM error: ${response.data.code}`);
      }

      return response.data.routes.map((route: any) => ({
        distance: route.distance,
        duration: route.duration,
        polyline: route.geometry,
        steps: route.legs[0]?.steps?.map((step: any) => ({
          distance: step.distance,
          duration: step.duration,
          instruction: this.formatInstruction(step.maneuver),
          maneuver: step.maneuver.type,
          startLocation: {
            lat: step.maneuver.location[1],
            lng: step.maneuver.location[0],
          },
          endLocation: {
            lat: step.maneuver.location[1],
            lng: step.maneuver.location[0],
          },
        })),
        bounds: this.calculateBounds(coordinates),
      }));
    } catch (error: any) {
      throw new Error(`OSM routing error: ${error.message}`);
    }
  }

  async getDistanceMatrix(request: DistanceMatrixRequest): Promise<DistanceMatrixResult[]> {
    const results: DistanceMatrixResult[] = [];
    const mode = this.mapTravelMode(request.mode);

    // OSRM table service
    const sources = request.origins.map((_, i) => i).join(';');
    const destinations = request.origins.length + ':' +
      request.destinations.map((_, i) => request.origins.length + i).join(';');

    const allCoords = [
      ...request.origins.map(o => `${o.lng},${o.lat}`),
      ...request.destinations.map(d => `${d.lng},${d.lat}`),
    ].join(';');

    const url = `${this.osrmUrl}/table/v1/${mode}/${allCoords}`;

    try {
      const response = await axios.get(url, {
        params: {
          sources,
          destinations,
        },
        headers: {
          'User-Agent': 'RideFlow-Maps-Service/1.0',
        },
      });

      if (response.data.code !== 'Ok') {
        throw new Error(`OSRM table error: ${response.data.code}`);
      }

      // Parse matrix results
      response.data.durations.forEach((row: number[], originIdx: number) => {
        row.forEach((duration: number, destIdx: number) => {
          if (duration !== null) {
            results.push({
              origin: request.origins[originIdx],
              destination: request.destinations[destIdx],
              duration: Math.round(duration),
              distance: response.data.distances?.[originIdx]?.[destIdx] || 0,
            });
          }
        });
      });

      return results;
    } catch (error: any) {
      throw new Error(`OSM distance matrix error: ${error.message}`);
    }
  }

  async getETA(request: ETARequest): Promise<ETAResult> {
    const routes = await this.getRoute({
      origin: request.origin,
      destination: request.destination,
      mode: request.mode,
    });

    const route = routes[0];
    const arrivalTime = new Date(Date.now() + route.duration * 1000);

    return {
      duration: route.duration,
      arrivalTime,
      distance: route.distance,
      trafficCondition: TrafficCondition.UNKNOWN, // OSM doesn't provide real-time traffic
    };
  }

  // ============================================
  // GEOCODING METHODS
  // ============================================

  async geocode(request: GeocodeRequest): Promise<GeocodeResult[]> {
    const params: any = {
      format: 'json',
      addressdetails: 1,
      limit: 5,
    };

    if (request.address) {
      params.q = request.address;
    } else if (request.location) {
      params.lat = request.location.lat;
      params.lon = request.location.lng;
    } else {
      throw new Error('Either address or location is required');
    }

    if (request.language) {
      params['accept-language'] = request.language;
    }

    if (request.region) {
      params.countrycodes = request.region;
    }

    try {
      const response = await axios.get(`${this.nominatimUrl}/search`, {
        params,
        headers: {
          'User-Agent': 'RideFlow-Maps-Service/1.0',
        },
      });

      return response.data.map((result: any) => ({
        formattedAddress: result.display_name,
        location: {
          lat: parseFloat(result.lat),
          lng: parseFloat(result.lon),
        },
        placeId: result.place_id?.toString(),
        types: [result.type, result.class],
        addressComponents: this.parseAddressComponents(result.address),
      }));
    } catch (error: any) {
      throw new Error(`OSM geocoding error: ${error.message}`);
    }
  }

  async reverseGeocode(location: LatLng): Promise<GeocodeResult> {
    const params = {
      format: 'json',
      lat: location.lat,
      lon: location.lng,
      addressdetails: 1,
      zoom: 18,
    };

    try {
      const response = await axios.get(`${this.nominatimUrl}/reverse`, {
        params,
        headers: {
          'User-Agent': 'RideFlow-Maps-Service/1.0',
        },
      });

      const result = response.data;

      return {
        formattedAddress: result.display_name,
        location: {
          lat: parseFloat(result.lat),
          lng: parseFloat(result.lon),
        },
        placeId: result.place_id?.toString(),
        types: [result.type, result.class],
        addressComponents: this.parseAddressComponents(result.address),
      };
    } catch (error: any) {
      throw new Error(`OSM reverse geocoding error: ${error.message}`);
    }
  }

  // ============================================
  // PLACES METHODS
  // ============================================

  async searchPlaces(request: PlaceSearchRequest): Promise<PlaceResult[]> {
    const params: any = {
      format: 'json',
      addressdetails: 1,
      limit: 20,
    };

    if (request.query) {
      params.q = request.query;
    }

    if (request.location) {
      params.lat = request.location.lat;
      params.lon = request.location.lng;
    }

    if (request.radius) {
      // Nominatim doesn't support exact radius, but we can filter results
      params.bounded = 1;
      params.viewbox = this.createViewbox(request.location!, request.radius);
    }

    if (request.type) {
      params.type = request.type;
    }

    if (request.language) {
      params['accept-language'] = request.language;
    }

    try {
      const response = await axios.get(`${this.nominatimUrl}/search`, {
        params,
        headers: {
          'User-Agent': 'RideFlow-Maps-Service/1.0',
        },
      });

      return response.data.map((place: any) => ({
        placeId: place.place_id?.toString() || '',
        name: place.name || place.display_name.split(',')[0],
        address: place.display_name,
        location: {
          lat: parseFloat(place.lat),
          lng: parseFloat(place.lon),
        },
        types: [place.type, place.class],
      }));
    } catch (error: any) {
      throw new Error(`OSM places search error: ${error.message}`);
    }
  }

  async getPlaceDetails(placeId: string): Promise<PlaceResult> {
    const params = {
      format: 'json',
      place_id: placeId,
      addressdetails: 1,
    };

    try {
      const response = await axios.get(`${this.nominatimUrl}/lookup`, {
        params,
        headers: {
          'User-Agent': 'RideFlow-Maps-Service/1.0',
        },
      });

      const place = response.data[0];

      if (!place) {
        throw new Error('Place not found');
      }

      return {
        placeId: place.place_id?.toString() || placeId,
        name: place.name || place.display_name.split(',')[0],
        address: place.display_name,
        location: {
          lat: parseFloat(place.lat),
          lng: parseFloat(place.lon),
        },
        types: [place.type, place.class],
      };
    } catch (error: any) {
      throw new Error(`OSM place details error: ${error.message}`);
    }
  }

  async autocomplete(request: AutocompleteRequest): Promise<AutocompletePrediction[]> {
    const params: any = {
      format: 'json',
      q: request.input,
      addressdetails: 1,
      limit: 10,
    };

    if (request.location) {
      params.lat = request.location.lat;
      params.lon = request.location.lng;
    }

    if (request.language) {
      params['accept-language'] = request.language;
    }

    try {
      const response = await axios.get(`${this.nominatimUrl}/search`, {
        params,
        headers: {
          'User-Agent': 'RideFlow-Maps-Service/1.0',
        },
      });

      return response.data.map((pred: any) => {
        const parts = pred.display_name.split(',');
        return {
          placeId: pred.place_id?.toString() || '',
          description: pred.display_name,
          mainText: parts[0]?.trim() || pred.display_name,
          secondaryText: parts.slice(1).join(',').trim(),
          types: [pred.type, pred.class],
        };
      });
    } catch (error: any) {
      throw new Error(`OSM autocomplete error: ${error.message}`);
    }
  }

  // ============================================
  // TRAFFIC METHOD
  // ============================================

  async getTraffic(request: TrafficRequest): Promise<TrafficResult> {
    // OSM/OSRM doesn't provide real-time traffic data
    // Return unknown traffic condition
    return {
      location: request.location,
      condition: TrafficCondition.UNKNOWN,
    };
  }

  // ============================================
  // HELPER METHODS
  // ============================================

  private mapTravelMode(mode?: TravelMode): string {
    const modeMap: Record<TravelMode, string> = {
      [TravelMode.DRIVING]: 'car',
      [TravelMode.WALKING]: 'foot',
      [TravelMode.BICYCLING]: 'bike',
      [TravelMode.TRANSIT]: 'car', // OSRM doesn't support transit, fallback to car
    };
    return modeMap[mode || TravelMode.DRIVING];
  }

  private formatInstruction(maneuver: any): string {
    const type = maneuver.type;
    const modifier = maneuver.modifier;

    const instructions: Record<string, string> = {
      'turn': `Turn ${modifier || ''}`,
      'new name': 'Continue',
      'depart': 'Depart',
      'arrive': 'Arrive at destination',
      'merge': 'Merge',
      'on ramp': 'Take the ramp',
      'off ramp': 'Take the exit',
      'fork': `Take the ${modifier || 'fork'}`,
      'end of road': `At the end of the road, turn ${modifier || ''}`,
      'continue': 'Continue straight',
      'roundabout': 'Enter the roundabout',
      'rotary': 'Enter the rotary',
      'roundabout turn': `Exit the roundabout ${modifier || ''}`,
    };

    return instructions[type] || `${type} ${modifier || ''}`.trim();
  }

  private parseAddressComponents(address: any): Array<{
    longName: string;
    shortName: string;
    types: string[];
  }> {
    if (!address) return [];

    const components = [];

    if (address.house_number) {
      components.push({
        longName: address.house_number,
        shortName: address.house_number,
        types: ['street_number'],
      });
    }

    if (address.road) {
      components.push({
        longName: address.road,
        shortName: address.road,
        types: ['route'],
      });
    }

    if (address.suburb || address.neighbourhood) {
      components.push({
        longName: address.suburb || address.neighbourhood,
        shortName: address.suburb || address.neighbourhood,
        types: ['sublocality'],
      });
    }

    if (address.city || address.town || address.village) {
      const locality = address.city || address.town || address.village;
      components.push({
        longName: locality,
        shortName: locality,
        types: ['locality'],
      });
    }

    if (address.state) {
      components.push({
        longName: address.state,
        shortName: address.state,
        types: ['administrative_area_level_1'],
      });
    }

    if (address.country) {
      components.push({
        longName: address.country,
        shortName: address.country_code?.toUpperCase() || address.country,
        types: ['country'],
      });
    }

    if (address.postcode) {
      components.push({
        longName: address.postcode,
        shortName: address.postcode,
        types: ['postal_code'],
      });
    }

    return components;
  }

  private calculateBounds(coordinates: number[][]): {
    northeast: LatLng;
    southwest: LatLng;
  } {
    const lats = coordinates.map(c => c[1]);
    const lngs = coordinates.map(c => c[0]);

    return {
      northeast: {
        lat: Math.max(...lats),
        lng: Math.max(...lngs),
      },
      southwest: {
        lat: Math.min(...lats),
        lng: Math.min(...lngs),
      },
    };
  }

  private createViewbox(location: LatLng, radiusMeters: number): string {
    // Approximate degrees per meter at this latitude
    const metersPerDegreeLat = 111320;
    const metersPerDegreeLng = 111320 * Math.cos((location.lat * Math.PI) / 180);

    const deltaLat = radiusMeters / metersPerDegreeLat;
    const deltaLng = radiusMeters / metersPerDegreeLng;

    const left = location.lng - deltaLng;
    const bottom = location.lat - deltaLat;
    const right = location.lng + deltaLng;
    const top = location.lat + deltaLat;

    return `${left},${bottom},${right},${top}`;
  }
}
