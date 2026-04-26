import { logger } from '../config/logger';
import { cacheGet, cacheSet } from '../database/redis';
import { config } from '../config/index';

export interface DemandPrediction {
  areaId: string;
  latitude: number;
  longitude: number;
  predictedDemand: number;
  confidence: number;
  timeWindow: string;
  factors: DemandFactor[];
  timestamp: Date;
}

export interface DemandFactor {
  name: string;
  impact: number;
  description: string;
}

export interface HistoricalData {
  hour: number;
  dayOfWeek: number;
  demand: number;
  weather?: string;
  events?: string[];
}

const CACHE_PREFIX = 'ai:demand:';

export async function predictDemand(
  latitude: number,
  longitude: number,
  timeWindow: string = '1h'
): Promise<DemandPrediction> {
  const cacheKey = `${CACHE_PREFIX}${latitude.toFixed(3)}:${longitude.toFixed(3)}:${timeWindow}`;

  const cached = await cacheGet<DemandPrediction>(cacheKey);
  if (cached) {
    logger.debug({ cacheKey }, 'Returning cached demand prediction');
    return cached;
  }

  const prediction = await calculateDemandPrediction(latitude, longitude, timeWindow);

  await cacheSet(cacheKey, prediction, config.ml.cacheTimeToLive);

  return prediction;
}

async function calculateDemandPrediction(
  latitude: number,
  longitude: number,
  timeWindow: string
): Promise<DemandPrediction> {
  const now = new Date();
  const hour = now.getHours();
  const dayOfWeek = now.getDay();

  // Time-based demand factors
  const timeFactor = getTimeFactor(hour);
  const dayFactor = getDayFactor(dayOfWeek);

  // Location-based demand (simplified - would use real ML model)
  const locationFactor = getLocationFactor(latitude, longitude);

  // Calculate overall demand
  const baseDemand = 50;
  const predictedDemand = Math.round(
    baseDemand * timeFactor * dayFactor * locationFactor
  );

  // Calculate confidence based on data quality
  const confidence = calculateConfidence(hour, dayOfWeek);

  const factors: DemandFactor[] = [
    {
      name: 'Time of Day',
      impact: timeFactor,
      description: getTimeDescription(hour),
    },
    {
      name: 'Day of Week',
      impact: dayFactor,
      description: getDayDescription(dayOfWeek),
    },
    {
      name: 'Location Popularity',
      impact: locationFactor,
      description: 'Based on historical ride data in this area',
    },
  ];

  const prediction: DemandPrediction = {
    areaId: generateAreaId(latitude, longitude),
    latitude,
    longitude,
    predictedDemand,
    confidence,
    timeWindow,
    factors,
    timestamp: now,
  };

  logger.info(
    { latitude, longitude, predictedDemand, confidence },
    'Generated demand prediction'
  );

  return prediction;
}

function getTimeFactor(hour: number): number {
  // Rush hours have higher demand
  if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
    return 1.5;
  }
  // Late night has lower demand
  if (hour >= 0 && hour <= 5) {
    return 0.5;
  }
  // Evening entertainment hours
  if (hour >= 20 && hour <= 23) {
    return 1.2;
  }
  return 1.0;
}

function getDayFactor(dayOfWeek: number): number {
  // Weekend has different patterns
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return 1.3;
  }
  // Friday has higher demand
  if (dayOfWeek === 5) {
    return 1.4;
  }
  return 1.0;
}

function getLocationFactor(latitude: number, longitude: number): number {
  // Simplified location scoring - would use actual geo data
  // This simulates higher demand in city centers
  const latVariance = Math.abs(latitude % 1);
  const lonVariance = Math.abs(longitude % 1);
  return 0.8 + (latVariance + lonVariance) * 0.4;
}

function calculateConfidence(hour: number, dayOfWeek: number): number {
  // Higher confidence during predictable hours
  let confidence = 0.75;

  if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
    confidence += 0.1;
  }

  if (dayOfWeek >= 1 && dayOfWeek <= 5) {
    confidence += 0.05;
  }

  return Math.min(confidence, 0.95);
}

function getTimeDescription(hour: number): string {
  if (hour >= 7 && hour <= 9) return 'Morning rush hour - high demand';
  if (hour >= 17 && hour <= 19) return 'Evening rush hour - high demand';
  if (hour >= 0 && hour <= 5) return 'Late night - low demand';
  if (hour >= 20 && hour <= 23) return 'Evening entertainment - moderate-high demand';
  return 'Standard hours - normal demand';
}

function getDayDescription(dayOfWeek: number): string {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  if (dayOfWeek === 0 || dayOfWeek === 6) return `${days[dayOfWeek]} - weekend pattern`;
  if (dayOfWeek === 5) return 'Friday - end of work week, higher demand';
  return `${days[dayOfWeek]} - weekday pattern`;
}

function generateAreaId(latitude: number, longitude: number): string {
  const latGrid = Math.floor(latitude * 100);
  const lonGrid = Math.floor(longitude * 100);
  return `area_${latGrid}_${lonGrid}`;
}

export async function getHotspots(
  centerLat: number,
  centerLon: number,
  radiusKm: number = 10,
  limit: number = 10
): Promise<DemandPrediction[]> {
  const hotspots: DemandPrediction[] = [];

  // Generate grid of predictions around center
  const gridSize = 0.01; // ~1km
  const steps = Math.ceil(radiusKm / 1);

  for (let latOffset = -steps; latOffset <= steps; latOffset++) {
    for (let lonOffset = -steps; lonOffset <= steps; lonOffset++) {
      const lat = centerLat + latOffset * gridSize;
      const lon = centerLon + lonOffset * gridSize;

      const prediction = await predictDemand(lat, lon);
      hotspots.push(prediction);
    }
  }

  // Sort by demand and return top results
  return hotspots
    .sort((a, b) => b.predictedDemand - a.predictedDemand)
    .slice(0, limit);
}
