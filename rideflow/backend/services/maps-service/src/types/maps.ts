// Common types for maps abstraction

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Location extends LatLng {
  address?: string;
  placeId?: string;
  name?: string;
}

export interface RouteRequest {
  origin: LatLng;
  destination: LatLng;
  waypoints?: LatLng[];
  optimizeWaypoints?: boolean;
  mode?: TravelMode;
  departureTime?: Date;
  avoidTolls?: boolean;
  avoidHighways?: boolean;
  alternatives?: boolean;
}

export interface Route {
  distance: number; // meters
  duration: number; // seconds
  durationInTraffic?: number;
  polyline: string;
  steps?: RouteStep[];
  bounds?: RouteBounds;
  warnings?: string[];
  tollInfo?: TollInfo;
}

export interface RouteStep {
  distance: number;
  duration: number;
  instruction: string;
  maneuver?: string;
  startLocation: LatLng;
  endLocation: LatLng;
}

export interface RouteBounds {
  northeast: LatLng;
  southwest: LatLng;
}

export interface TollInfo {
  hasTolls: boolean;
  estimatedCost?: number;
  currency?: string;
}

export interface DistanceMatrixRequest {
  origins: LatLng[];
  destinations: LatLng[];
  mode?: TravelMode;
  departureTime?: Date;
}

export interface DistanceMatrixResult {
  origin: LatLng;
  destination: LatLng;
  distance: number;
  duration: number;
  durationInTraffic?: number;
}

export interface GeocodeRequest {
  address?: string;
  location?: LatLng;
  language?: string;
  region?: string;
}

export interface GeocodeResult {
  formattedAddress: string;
  location: LatLng;
  placeId?: string;
  types: string[];
  addressComponents?: AddressComponent[];
}

export interface AddressComponent {
  longName: string;
  shortName: string;
  types: string[];
}

export interface PlaceSearchRequest {
  query?: string;
  location?: LatLng;
  radius?: number; // meters
  type?: string;
  language?: string;
}

export interface PlaceResult {
  placeId: string;
  name: string;
  address: string;
  location: LatLng;
  types: string[];
  rating?: number;
  priceLevel?: number;
  openNow?: boolean;
  photos?: string[];
}

export interface AutocompleteRequest {
  input: string;
  location?: LatLng;
  radius?: number;
  sessionToken?: string;
  types?: string[];
  language?: string;
}

export interface AutocompletePrediction {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
  types: string[];
  distanceMeters?: number;
}

export interface ETARequest {
  origin: LatLng;
  destination: LatLng;
  departureTime?: Date;
  mode?: TravelMode;
}

export interface ETAResult {
  duration: number; // seconds
  durationInTraffic?: number;
  arrivalTime: Date;
  distance: number;
  trafficCondition?: TrafficCondition;
}

export interface TrafficRequest {
  location: LatLng;
  radius?: number;
}

export interface TrafficResult {
  location: LatLng;
  condition: TrafficCondition;
  speedKph?: number;
  freeFlowSpeedKph?: number;
  congestionLevel?: number; // 0-100
}

export enum TravelMode {
  DRIVING = 'driving',
  WALKING = 'walking',
  BICYCLING = 'bicycling',
  TRANSIT = 'transit',
}

export enum TrafficCondition {
  UNKNOWN = 'unknown',
  FREE_FLOW = 'free_flow',
  LIGHT = 'light',
  MODERATE = 'moderate',
  HEAVY = 'heavy',
  BLOCKED = 'blocked',
}

export enum MapProvider {
  GOOGLE = 'google',
  MAPBOX = 'mapbox',
  HERE = 'here',
  OSM = 'osm',
}

// Provider interface that all map providers must implement
export interface IMapProvider {
  name: MapProvider;

  // Routing
  getRoute(request: RouteRequest): Promise<Route[]>;
  getDistanceMatrix(request: DistanceMatrixRequest): Promise<DistanceMatrixResult[]>;
  getETA(request: ETARequest): Promise<ETAResult>;

  // Geocoding
  geocode(request: GeocodeRequest): Promise<GeocodeResult[]>;
  reverseGeocode(location: LatLng): Promise<GeocodeResult>;

  // Places
  searchPlaces(request: PlaceSearchRequest): Promise<PlaceResult[]>;
  getPlaceDetails(placeId: string): Promise<PlaceResult>;
  autocomplete(request: AutocompleteRequest): Promise<AutocompletePrediction[]>;

  // Traffic
  getTraffic(request: TrafficRequest): Promise<TrafficResult>;
}
