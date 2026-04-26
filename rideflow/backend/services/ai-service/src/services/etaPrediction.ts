import { logger } from '../config/logger';
import { cacheGet, cacheSet } from '../database/redis';
import { config } from '../config/index';

export interface ETAPrediction {
  pickupEta: number; // seconds
  dropoffEta: number; // seconds
  totalEta: number; // seconds
  confidence: number;
  factors: ETAFactor[];
  route: RouteSegment[];
  timestamp: Date;
}

export interface ETAFactor {
  name: string;
  adjustment: number; // percentage adjustment
  description: string;
}

export interface RouteSegment {
  startLat: number;
  startLon: number;
  endLat: number;
  endLon: number;
  distanceKm: number;
  estimatedSeconds: number;
}

const CACHE_PREFIX = 'ai:eta:';
const EARTH_RADIUS_KM = 6371;

export async function predictETA(
  driverLat: number,
  driverLon: number,
  pickupLat: number,
  pickupLon: number,
  dropoffLat: number,
  dropoffLon: number
): Promise<ETAPrediction> {
  const cacheKey = `${CACHE_PREFIX}${driverLat.toFixed(4)}:${driverLon.toFixed(4)}:${pickupLat.toFixed(4)}:${pickupLon.toFixed(4)}:${dropoffLat.toFixed(4)}:${dropoffLon.toFixed(4)}`;

  const cached = await cacheGet<ETAPrediction>(cacheKey);
  if (cached) {
    logger.debug({ cacheKey }, 'Returning cached ETA prediction');
    return cached;
  }

  const prediction = calculateETAPrediction(
    driverLat,
    driverLon,
    pickupLat,
    pickupLon,
    dropoffLat,
    dropoffLon
  );

  await cacheSet(cacheKey, prediction, 300); // Cache for 5 minutes

  return prediction;
}

function calculateETAPrediction(
  driverLat: number,
  driverLon: number,
  pickupLat: number,
  pickupLon: number,
  dropoffLat: number,
  dropoffLon: number
): ETAPrediction {
  const now = new Date();
  const hour = now.getHours();

  // Calculate distances
  const pickupDistance = haversineDistance(driverLat, driverLon, pickupLat, pickupLon);
  const rideDistance = haversineDistance(pickupLat, pickupLon, dropoffLat, dropoffLon);

  // Base speed assumptions (km/h)
  const baseSpeedCity = 25;
  const baseSpeedHighway = 60;

  // Estimate if route includes highway (simplified)
  const totalDistance = pickupDistance + rideDistance;
  const hasHighway = totalDistance > 10;

  const avgSpeed = hasHighway
    ? baseSpeedCity * 0.6 + baseSpeedHighway * 0.4
    : baseSpeedCity;

  // Calculate base ETAs (in seconds)
  const basePickupEta = (pickupDistance / avgSpeed) * 3600;
  const baseRideEta = (rideDistance / avgSpeed) * 3600;

  // Apply traffic adjustments
  const trafficFactor = getTrafficFactor(hour);
  const weatherFactor = 1.0; // Would integrate with weather API

  const pickupEta = Math.round(basePickupEta * trafficFactor * weatherFactor);
  const dropoffEta = Math.round(baseRideEta * trafficFactor * weatherFactor);
  const totalEta = pickupEta + dropoffEta;

  // Build factors
  const factors: ETAFactor[] = [
    {
      name: 'Traffic Conditions',
      adjustment: (trafficFactor - 1) * 100,
      description: getTrafficDescription(hour),
    },
    {
      name: 'Route Type',
      adjustment: hasHighway ? -15 : 0,
      description: hasHighway ? 'Highway route available' : 'City streets only',
    },
  ];

  // Build route segments
  const route: RouteSegment[] = [
    {
      startLat: driverLat,
      startLon: driverLon,
      endLat: pickupLat,
      endLon: pickupLon,
      distanceKm: Math.round(pickupDistance * 10) / 10,
      estimatedSeconds: pickupEta,
    },
    {
      startLat: pickupLat,
      startLon: pickupLon,
      endLat: dropoffLat,
      endLon: dropoffLon,
      distanceKm: Math.round(rideDistance * 10) / 10,
      estimatedSeconds: dropoffEta,
    },
  ];

  const confidence = calculateETAConfidence(hour, totalDistance);

  logger.info(
    {
      pickupDistance: Math.round(pickupDistance * 10) / 10,
      rideDistance: Math.round(rideDistance * 10) / 10,
      pickupEta,
      dropoffEta,
      confidence,
    },
    'Generated ETA prediction'
  );

  return {
    pickupEta,
    dropoffEta,
    totalEta,
    confidence,
    factors,
    route,
    timestamp: now,
  };
}

function haversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_KM * c;
}

function getTrafficFactor(hour: number): number {
  // Rush hours have significantly longer travel times
  if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
    return 1.5;
  }
  // Late night has minimal traffic
  if (hour >= 0 && hour <= 5) {
    return 0.8;
  }
  // Lunch time slight increase
  if (hour >= 12 && hour <= 13) {
    return 1.15;
  }
  return 1.0;
}

function getTrafficDescription(hour: number): string {
  if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
    return 'Heavy traffic - rush hour conditions';
  }
  if (hour >= 0 && hour <= 5) {
    return 'Light traffic - optimal conditions';
  }
  if (hour >= 12 && hour <= 13) {
    return 'Moderate traffic - lunch hour';
  }
  return 'Normal traffic conditions';
}

function calculateETAConfidence(hour: number, distance: number): number {
  let confidence = 0.8;

  // Lower confidence during unpredictable hours
  if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
    confidence -= 0.1;
  }

  // Lower confidence for longer distances
  if (distance > 20) {
    confidence -= 0.1;
  } else if (distance > 10) {
    confidence -= 0.05;
  }

  return Math.max(confidence, 0.5);
}

export async function batchPredictETA(
  requests: Array<{
    driverLat: number;
    driverLon: number;
    pickupLat: number;
    pickupLon: number;
    dropoffLat: number;
    dropoffLon: number;
  }>
): Promise<ETAPrediction[]> {
  return Promise.all(
    requests.map((req) =>
      predictETA(
        req.driverLat,
        req.driverLon,
        req.pickupLat,
        req.pickupLon,
        req.dropoffLat,
        req.dropoffLon
      )
    )
  );
}
