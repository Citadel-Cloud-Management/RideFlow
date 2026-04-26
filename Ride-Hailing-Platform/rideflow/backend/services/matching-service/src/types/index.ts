// ===========================================
// LOCATION TYPES
// ===========================================
export interface Location {
  lat: number;
  lng: number;
  address?: string;
}

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

// ===========================================
// VEHICLE TYPES
// ===========================================
export enum VehicleType {
  ECONOMY = 'economy',
  COMFORT = 'comfort',
  PREMIUM = 'premium',
  XL = 'xl',
  BIKE = 'bike',
  POOL = 'pool',
}

// ===========================================
// DRIVER TYPES
// ===========================================
export enum DriverStatus {
  ONLINE = 'online',
  OFFLINE = 'offline',
  BUSY = 'busy',
  ON_TRIP = 'on_trip',
}

export interface Driver {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  phone: string;
  rating: number;
  totalRides: number;
  acceptanceRate: number;
  vehicleType: VehicleType;
  vehicle: {
    make: string;
    model: string;
    year: number;
    color: string;
    licensePlate: string;
  };
  location: Location;
  status: DriverStatus;
  lastLocationUpdate: Date;
}

export interface DriverLocation {
  driverId: string;
  location: Location;
  heading?: number;
  speed?: number;
  timestamp: Date;
  status: DriverStatus;
  vehicleType: VehicleType;
}

// ===========================================
// MATCHING TYPES
// ===========================================
export interface MatchRequest {
  rideId: string;
  riderId: string;
  pickup: Location;
  dropoff: Location;
  vehicleType: VehicleType;
  maxDistance?: number;
  maxDrivers?: number;
  excludeDrivers?: string[];
  preferences?: MatchPreferences;
}

export interface MatchPreferences {
  prioritizeRating?: boolean;
  prioritizeDistance?: boolean;
  minRating?: number;
  maxEta?: number;
}

export interface MatchedDriver {
  driverId: string;
  distance: number;
  eta: number;
  score: number;
  rating?: number;
  vehicleType: VehicleType;
  location: Location;
}

export interface MatchResult {
  rideId: string;
  drivers: MatchedDriver[];
  searchRadiusKm: number;
  timestamp: Date;
}

// ===========================================
// AREA STATISTICS
// ===========================================
export interface AreaStats {
  totalDrivers: number;
  availableDrivers: number;
  byVehicleType: Record<VehicleType, number>;
  averageEta: number;
  demandLevel: 'low' | 'normal' | 'high' | 'surge';
}

// ===========================================
// REDIS GEO TYPES
// ===========================================
export interface GeoMember {
  key: string;
  longitude: number;
  latitude: number;
}

export interface GeoSearchResult {
  key: string;
  distance: number;
  coordinates: {
    longitude: number;
    latitude: number;
  };
}

// ===========================================
// KAFKA EVENT TYPES
// ===========================================
export interface KafkaEvent {
  eventId: string;
  eventType: string;
  timestamp: Date;
  data: any;
}

export enum KafkaEventType {
  DRIVER_LOCATION_UPDATED = 'driver.location_updated',
  DRIVER_STATUS_CHANGED = 'driver.status_changed',
  MATCH_REQUESTED = 'matching.requested',
  MATCH_FOUND = 'matching.driver_found',
  MATCH_FAILED = 'matching.no_drivers',
  RIDE_ASSIGNED = 'matching.assigned',
  RIDE_CANCELLED = 'matching.cancelled',
}
