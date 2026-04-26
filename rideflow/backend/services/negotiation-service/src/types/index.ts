// ===========================================
// NEGOTIATION TYPES
// ===========================================

export interface Location {
  lat: number;
  lng: number;
  address?: string;
}

export enum VehicleType {
  ECONOMY = 'economy',
  COMFORT = 'comfort',
  PREMIUM = 'premium',
  XL = 'xl',
  BIKE = 'bike',
}

export enum NegotiationStatus {
  OPEN = 'open',           // Waiting for driver offers
  ACCEPTED = 'accepted',   // Rider accepted an offer
  EXPIRED = 'expired',     // Negotiation timed out
  CANCELLED = 'cancelled', // Rider cancelled
  COMPLETED = 'completed', // Ride was completed
}

export enum OfferStatus {
  PENDING = 'pending',     // Waiting for rider response
  ACCEPTED = 'accepted',   // Rider accepted this offer
  REJECTED = 'rejected',   // Rider rejected this offer
  EXPIRED = 'expired',     // Offer timed out
  WITHDRAWN = 'withdrawn', // Driver withdrew the offer
}

export interface NegotiationRequest {
  riderId: string;
  pickup: Location;
  dropoff: Location;
  vehicleType: VehicleType;
  proposedFare: number;
  currency: string;
  notes?: string;
  maxWaitTimeSeconds?: number;
}

export interface Negotiation {
  id: string;
  riderId: string;
  pickup: Location;
  dropoff: Location;
  vehicleType: VehicleType;
  proposedFare: number;
  suggestedMinFare: number;
  suggestedMaxFare: number;
  currency: string;
  status: NegotiationStatus;
  notes?: string;
  acceptedOfferId?: string;
  acceptedDriverId?: string;
  acceptedFare?: number;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface DriverOffer {
  id: string;
  negotiationId: string;
  driverId: string;
  driverName: string;
  driverRating: number;
  driverTotalRides: number;
  vehicleMake: string;
  vehicleModel: string;
  vehicleColor: string;
  vehiclePlate: string;
  vehicleType: VehicleType;
  offeredFare: number;
  eta: number; // seconds
  distance: number; // meters from pickup
  status: OfferStatus;
  counterOfferCount: number;
  message?: string;
  createdAt: Date;
  expiresAt: Date;
}

export interface CounterOffer {
  id: string;
  negotiationId: string;
  offerId: string;
  fromUserId: string;
  fromUserType: 'rider' | 'driver';
  amount: number;
  message?: string;
  createdAt: Date;
}

export interface NegotiationWithOffers extends Negotiation {
  offers: DriverOffer[];
  counterOffers: CounterOffer[];
}

export interface DriverInfo {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  avatar?: string;
  rating: number;
  totalRides: number;
  vehicle: {
    make: string;
    model: string;
    color: string;
    licensePlate: string;
    type: VehicleType;
  };
  location: Location;
  eta?: number;
}

// ===========================================
// EVENTS
// ===========================================

export interface NegotiationCreatedEvent {
  negotiationId: string;
  riderId: string;
  pickup: Location;
  dropoff: Location;
  vehicleType: VehicleType;
  proposedFare: number;
  currency: string;
  expiresAt: Date;
}

export interface DriverOfferReceivedEvent {
  negotiationId: string;
  offer: DriverOffer;
}

export interface OfferAcceptedEvent {
  negotiationId: string;
  offerId: string;
  riderId: string;
  driverId: string;
  acceptedFare: number;
}

export interface NegotiationExpiredEvent {
  negotiationId: string;
  riderId: string;
  reason: string;
}

// ===========================================
// API RESPONSES
// ===========================================

export interface FareSuggestion {
  minFare: number;
  maxFare: number;
  recommendedFare: number;
  estimatedDistance: number;
  estimatedDuration: number;
  baseFare: number;
  distanceFare: number;
  timeFare: number;
  surgeMultiplier: number;
  demandLevel: 'low' | 'normal' | 'high' | 'very_high';
}

export interface CreateNegotiationResponse {
  negotiation: Negotiation;
  fareSuggestion: FareSuggestion;
}

export interface NegotiationStatsResponse {
  totalNegotiations: number;
  successRate: number;
  averageDiscount: number;
  averageOffersPerNegotiation: number;
  averageTimeToAccept: number;
}
