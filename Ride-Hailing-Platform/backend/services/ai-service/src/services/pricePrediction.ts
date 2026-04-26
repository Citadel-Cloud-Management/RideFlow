import { logger } from '../config/logger';
import { cacheGet, cacheSet } from '../database/redis';
import { predictDemand } from './demandPrediction';
import { predictETA } from './etaPrediction';

export interface PricePrediction {
  basePrice: number;
  suggestedPrice: number;
  surgeFactor: number;
  breakdown: PriceBreakdown;
  confidence: number;
  validUntil: Date;
  factors: PriceFactor[];
}

export interface PriceBreakdown {
  baseFare: number;
  distanceFare: number;
  timeFare: number;
  surgeAmount: number;
  serviceFee: number;
  totalBeforeTax: number;
  estimatedTax: number;
  total: number;
}

export interface PriceFactor {
  name: string;
  impact: string;
  value: number;
}

const CACHE_PREFIX = 'ai:price:';

// Pricing constants
const BASE_FARE = 2.5;
const PER_KM_RATE = 1.5;
const PER_MINUTE_RATE = 0.25;
const SERVICE_FEE_PERCENT = 0.15;
const TAX_RATE = 0.08;
const MIN_FARE = 5.0;

export async function predictPrice(
  pickupLat: number,
  pickupLon: number,
  dropoffLat: number,
  dropoffLon: number,
  vehicleType: string = 'standard'
): Promise<PricePrediction> {
  const cacheKey = `${CACHE_PREFIX}${pickupLat.toFixed(4)}:${pickupLon.toFixed(4)}:${dropoffLat.toFixed(4)}:${dropoffLon.toFixed(4)}:${vehicleType}`;

  const cached = await cacheGet<PricePrediction>(cacheKey);
  if (cached && new Date(cached.validUntil) > new Date()) {
    logger.debug({ cacheKey }, 'Returning cached price prediction');
    return cached;
  }

  const prediction = await calculatePricePrediction(
    pickupLat,
    pickupLon,
    dropoffLat,
    dropoffLon,
    vehicleType
  );

  await cacheSet(cacheKey, prediction, 300); // Cache for 5 minutes

  return prediction;
}

async function calculatePricePrediction(
  pickupLat: number,
  pickupLon: number,
  dropoffLat: number,
  dropoffLon: number,
  vehicleType: string
): Promise<PricePrediction> {
  // Get ETA to calculate time and distance
  const eta = await predictETA(
    pickupLat, // Use pickup as driver location for estimation
    pickupLon,
    pickupLat,
    pickupLon,
    dropoffLat,
    dropoffLon
  );

  // Get demand prediction for surge calculation
  const demand = await predictDemand(pickupLat, pickupLon);

  // Calculate distance from route segments
  const distanceKm = eta.route.reduce((sum, seg) => sum + seg.distanceKm, 0);
  const estimatedMinutes = eta.totalEta / 60;

  // Vehicle type multipliers
  const vehicleMultiplier = getVehicleMultiplier(vehicleType);

  // Calculate surge factor based on demand
  const surgeFactor = calculateSurgeFactor(demand.predictedDemand);

  // Calculate base components
  const baseFare = BASE_FARE * vehicleMultiplier;
  const distanceFare = distanceKm * PER_KM_RATE * vehicleMultiplier;
  const timeFare = estimatedMinutes * PER_MINUTE_RATE;

  // Calculate subtotal before surge
  const subtotal = baseFare + distanceFare + timeFare;

  // Apply surge
  const surgeAmount = subtotal * (surgeFactor - 1);
  const afterSurge = subtotal + surgeAmount;

  // Apply service fee
  const serviceFee = afterSurge * SERVICE_FEE_PERCENT;
  const totalBeforeTax = afterSurge + serviceFee;

  // Calculate tax
  const estimatedTax = totalBeforeTax * TAX_RATE;
  const total = Math.max(totalBeforeTax + estimatedTax, MIN_FARE);

  const breakdown: PriceBreakdown = {
    baseFare: round(baseFare),
    distanceFare: round(distanceFare),
    timeFare: round(timeFare),
    surgeAmount: round(surgeAmount),
    serviceFee: round(serviceFee),
    totalBeforeTax: round(totalBeforeTax),
    estimatedTax: round(estimatedTax),
    total: round(total),
  };

  const factors: PriceFactor[] = [
    {
      name: 'Distance',
      impact: `${round(distanceKm)} km`,
      value: distanceFare,
    },
    {
      name: 'Estimated Time',
      impact: `${Math.round(estimatedMinutes)} min`,
      value: timeFare,
    },
    {
      name: 'Vehicle Type',
      impact: vehicleType,
      value: vehicleMultiplier,
    },
    {
      name: 'Demand Level',
      impact: getSurgeDescription(surgeFactor),
      value: surgeFactor,
    },
  ];

  const confidence = calculatePriceConfidence(distanceKm, surgeFactor);
  const validUntil = new Date(Date.now() + 5 * 60 * 1000); // Valid for 5 minutes

  logger.info(
    {
      distanceKm: round(distanceKm),
      estimatedMinutes: Math.round(estimatedMinutes),
      surgeFactor,
      total: breakdown.total,
    },
    'Generated price prediction'
  );

  return {
    basePrice: round(subtotal),
    suggestedPrice: breakdown.total,
    surgeFactor,
    breakdown,
    confidence,
    validUntil,
    factors,
  };
}

function getVehicleMultiplier(vehicleType: string): number {
  const multipliers: Record<string, number> = {
    economy: 0.85,
    standard: 1.0,
    comfort: 1.3,
    premium: 1.6,
    xl: 1.4,
    luxury: 2.0,
  };
  return multipliers[vehicleType.toLowerCase()] || 1.0;
}

function calculateSurgeFactor(predictedDemand: number): number {
  // No surge below 60% demand
  if (predictedDemand < 60) {
    return 1.0;
  }

  // Gradual surge increase
  if (predictedDemand < 80) {
    return 1.2;
  }

  if (predictedDemand < 100) {
    return 1.5;
  }

  if (predictedDemand < 120) {
    return 1.8;
  }

  // Cap at 2.5x
  return Math.min(2.0 + (predictedDemand - 120) * 0.01, 2.5);
}

function getSurgeDescription(surgeFactor: number): string {
  if (surgeFactor <= 1.0) return 'Normal pricing';
  if (surgeFactor <= 1.2) return 'Slight increase';
  if (surgeFactor <= 1.5) return 'Moderate demand';
  if (surgeFactor <= 1.8) return 'High demand';
  return 'Very high demand';
}

function calculatePriceConfidence(distanceKm: number, surgeFactor: number): number {
  let confidence = 0.9;

  // Long distances are less predictable
  if (distanceKm > 30) {
    confidence -= 0.1;
  } else if (distanceKm > 15) {
    confidence -= 0.05;
  }

  // High surge periods are volatile
  if (surgeFactor > 1.5) {
    confidence -= 0.1;
  }

  return Math.max(confidence, 0.6);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function getPriceRange(
  pickupLat: number,
  pickupLon: number,
  dropoffLat: number,
  dropoffLon: number
): Promise<{
  economy: PricePrediction;
  standard: PricePrediction;
  comfort: PricePrediction;
  premium: PricePrediction;
}> {
  const [economy, standard, comfort, premium] = await Promise.all([
    predictPrice(pickupLat, pickupLon, dropoffLat, dropoffLon, 'economy'),
    predictPrice(pickupLat, pickupLon, dropoffLat, dropoffLon, 'standard'),
    predictPrice(pickupLat, pickupLon, dropoffLat, dropoffLon, 'comfort'),
    predictPrice(pickupLat, pickupLon, dropoffLat, dropoffLon, 'premium'),
  ]);

  return { economy, standard, comfort, premium };
}
