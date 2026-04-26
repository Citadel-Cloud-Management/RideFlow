import { logger } from '../config/logger';
import { cacheGet, cacheSet } from '../database/redis';

export interface DriverScore {
  driverId: string;
  overallScore: number;
  components: ScoreComponent[];
  recommendation: string;
  rank: number;
}

export interface ScoreComponent {
  name: string;
  weight: number;
  score: number;
  weightedScore: number;
}

export interface DriverProfile {
  id: string;
  rating: number;
  totalRides: number;
  acceptanceRate: number;
  cancellationRate: number;
  onTimeRate: number;
  distanceKm: number;
  vehicleType: string;
  isOnline: boolean;
  currentLat: number;
  currentLon: number;
}

const CACHE_PREFIX = 'ai:driver:score:';

// Scoring weights
const WEIGHTS = {
  proximity: 0.30,
  rating: 0.25,
  acceptance: 0.15,
  onTime: 0.15,
  experience: 0.10,
  cancellation: 0.05,
};

export async function scoreDrivers(
  pickupLat: number,
  pickupLon: number,
  drivers: DriverProfile[],
  vehiclePreference?: string
): Promise<DriverScore[]> {
  const scores: DriverScore[] = [];

  for (const driver of drivers) {
    if (!driver.isOnline) continue;

    // Skip if vehicle type doesn't match preference
    if (vehiclePreference && driver.vehicleType !== vehiclePreference) {
      continue;
    }

    const score = await scoreDriver(driver, pickupLat, pickupLon);
    scores.push(score);
  }

  // Sort by overall score and assign ranks
  scores.sort((a, b) => b.overallScore - a.overallScore);
  scores.forEach((score, index) => {
    score.rank = index + 1;
  });

  logger.info(
    {
      totalDrivers: drivers.length,
      scoredDrivers: scores.length,
      topScore: scores[0]?.overallScore,
    },
    'Scored drivers for recommendation'
  );

  return scores;
}

async function scoreDriver(
  driver: DriverProfile,
  pickupLat: number,
  pickupLon: number
): Promise<DriverScore> {
  const cacheKey = `${CACHE_PREFIX}${driver.id}:${pickupLat.toFixed(3)}:${pickupLon.toFixed(3)}`;

  const cached = await cacheGet<DriverScore>(cacheKey);
  if (cached) {
    return cached;
  }

  const components: ScoreComponent[] = [];

  // Proximity score (closer is better)
  const proximityScore = calculateProximityScore(
    driver.currentLat,
    driver.currentLon,
    pickupLat,
    pickupLon
  );
  components.push({
    name: 'Proximity',
    weight: WEIGHTS.proximity,
    score: proximityScore,
    weightedScore: proximityScore * WEIGHTS.proximity,
  });

  // Rating score (normalized to 0-100)
  const ratingScore = (driver.rating / 5) * 100;
  components.push({
    name: 'Rating',
    weight: WEIGHTS.rating,
    score: ratingScore,
    weightedScore: ratingScore * WEIGHTS.rating,
  });

  // Acceptance rate score
  const acceptanceScore = driver.acceptanceRate;
  components.push({
    name: 'Acceptance Rate',
    weight: WEIGHTS.acceptance,
    score: acceptanceScore,
    weightedScore: acceptanceScore * WEIGHTS.acceptance,
  });

  // On-time performance score
  const onTimeScore = driver.onTimeRate;
  components.push({
    name: 'On-Time Performance',
    weight: WEIGHTS.onTime,
    score: onTimeScore,
    weightedScore: onTimeScore * WEIGHTS.onTime,
  });

  // Experience score (based on total rides)
  const experienceScore = calculateExperienceScore(driver.totalRides);
  components.push({
    name: 'Experience',
    weight: WEIGHTS.experience,
    score: experienceScore,
    weightedScore: experienceScore * WEIGHTS.experience,
  });

  // Cancellation penalty (lower is better)
  const cancellationScore = 100 - driver.cancellationRate;
  components.push({
    name: 'Reliability',
    weight: WEIGHTS.cancellation,
    score: cancellationScore,
    weightedScore: cancellationScore * WEIGHTS.cancellation,
  });

  // Calculate overall score
  const overallScore = components.reduce((sum, c) => sum + c.weightedScore, 0);

  const driverScore: DriverScore = {
    driverId: driver.id,
    overallScore: Math.round(overallScore * 10) / 10,
    components,
    recommendation: getRecommendation(overallScore),
    rank: 0, // Will be set after sorting
  };

  await cacheSet(cacheKey, driverScore, 60); // Cache for 1 minute

  return driverScore;
}

function calculateProximityScore(
  driverLat: number,
  driverLon: number,
  pickupLat: number,
  pickupLon: number
): number {
  const distanceKm = haversineDistance(driverLat, driverLon, pickupLat, pickupLon);

  // Score based on distance brackets
  if (distanceKm <= 1) return 100;
  if (distanceKm <= 2) return 90;
  if (distanceKm <= 3) return 80;
  if (distanceKm <= 5) return 70;
  if (distanceKm <= 8) return 50;
  if (distanceKm <= 10) return 30;
  return Math.max(10, 30 - (distanceKm - 10) * 2);
}

function haversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function calculateExperienceScore(totalRides: number): number {
  // Score based on ride count brackets
  if (totalRides >= 5000) return 100;
  if (totalRides >= 2000) return 90;
  if (totalRides >= 1000) return 80;
  if (totalRides >= 500) return 70;
  if (totalRides >= 100) return 60;
  if (totalRides >= 50) return 50;
  return Math.max(30, 30 + totalRides * 0.4);
}

function getRecommendation(score: number): string {
  if (score >= 90) return 'Highly Recommended';
  if (score >= 80) return 'Recommended';
  if (score >= 70) return 'Good Match';
  if (score >= 60) return 'Acceptable';
  return 'Available';
}

export async function getTopDrivers(
  pickupLat: number,
  pickupLon: number,
  drivers: DriverProfile[],
  limit: number = 5,
  vehiclePreference?: string
): Promise<DriverScore[]> {
  const allScores = await scoreDrivers(pickupLat, pickupLon, drivers, vehiclePreference);
  return allScores.slice(0, limit);
}

export function explainScore(driverScore: DriverScore): string {
  const explanations: string[] = [];

  for (const component of driverScore.components) {
    const impact = component.score >= 80 ? 'positive' : component.score >= 60 ? 'neutral' : 'negative';
    explanations.push(
      `${component.name}: ${Math.round(component.score)}% (${impact} impact, ${Math.round(component.weight * 100)}% weight)`
    );
  }

  return `Driver ${driverScore.driverId} - ${driverScore.recommendation}\n` +
    `Overall Score: ${driverScore.overallScore}/100\n` +
    `Breakdown:\n${explanations.map(e => `  - ${e}`).join('\n')}`;
}
