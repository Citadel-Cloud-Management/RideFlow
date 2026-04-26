import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('AI Prediction Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Demand Prediction', () => {
    const getTimeFactor = (hour: number): number => {
      if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
        return 1.5; // Rush hours
      }
      if (hour >= 0 && hour <= 5) {
        return 0.5; // Late night
      }
      if (hour >= 20 && hour <= 23) {
        return 1.2; // Evening
      }
      return 1.0;
    };

    const getDayFactor = (dayOfWeek: number): number => {
      if (dayOfWeek === 0 || dayOfWeek === 6) {
        return 1.3; // Weekend
      }
      if (dayOfWeek === 5) {
        return 1.4; // Friday
      }
      return 1.0;
    };

    it('should identify rush hour demand', () => {
      expect(getTimeFactor(8)).toBe(1.5); // Morning rush
      expect(getTimeFactor(18)).toBe(1.5); // Evening rush
    });

    it('should identify low demand periods', () => {
      expect(getTimeFactor(3)).toBe(0.5); // Late night
    });

    it('should identify weekend patterns', () => {
      expect(getDayFactor(0)).toBe(1.3); // Sunday
      expect(getDayFactor(6)).toBe(1.3); // Saturday
    });

    it('should identify Friday peak', () => {
      expect(getDayFactor(5)).toBe(1.4);
    });
  });

  describe('ETA Prediction', () => {
    const haversineDistance = (
      lat1: number,
      lon1: number,
      lat2: number,
      lon2: number
    ): number => {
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
    };

    const getTrafficFactor = (hour: number): number => {
      if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
        return 1.5;
      }
      if (hour >= 0 && hour <= 5) {
        return 0.8;
      }
      if (hour >= 12 && hour <= 13) {
        return 1.15;
      }
      return 1.0;
    };

    const predictETA = (
      distanceKm: number,
      avgSpeedKmh: number,
      hour: number
    ): number => {
      const trafficFactor = getTrafficFactor(hour);
      const baseTimeHours = distanceKm / avgSpeedKmh;
      return Math.round(baseTimeHours * trafficFactor * 60); // Minutes
    };

    it('should calculate base ETA correctly', () => {
      // 10km at 30km/h = 20 min, no traffic factor
      expect(predictETA(10, 30, 10)).toBe(20);
    });

    it('should apply traffic factor during rush hour', () => {
      const normalETA = predictETA(10, 30, 10);
      const rushHourETA = predictETA(10, 30, 8);

      expect(rushHourETA).toBeGreaterThan(normalETA);
      expect(rushHourETA).toBe(30); // 20 * 1.5
    });

    it('should reduce ETA during late night', () => {
      const normalETA = predictETA(10, 30, 10);
      const lateNightETA = predictETA(10, 30, 3);

      expect(lateNightETA).toBeLessThan(normalETA);
    });

    it('should calculate distance accurately', () => {
      // Short distance test (about 1km)
      const distance = haversineDistance(40.7128, -74.006, 40.7218, -74.006);
      expect(distance).toBeGreaterThan(0.9);
      expect(distance).toBeLessThan(1.1);
    });
  });

  describe('Price Prediction', () => {
    const calculateSurgeFactor = (predictedDemand: number): number => {
      if (predictedDemand < 60) return 1.0;
      if (predictedDemand < 80) return 1.2;
      if (predictedDemand < 100) return 1.5;
      if (predictedDemand < 120) return 1.8;
      return Math.min(2.0 + (predictedDemand - 120) * 0.01, 2.5);
    };

    const predictPrice = (
      distanceKm: number,
      durationMin: number,
      surgeFactor: number,
      vehicleMultiplier: number = 1.0
    ): number => {
      const baseFare = 2.5;
      const perKm = 1.5;
      const perMin = 0.25;

      const subtotal = (baseFare + distanceKm * perKm + durationMin * perMin) * vehicleMultiplier;
      return Math.round(subtotal * surgeFactor * 100) / 100;
    };

    it('should return no surge for low demand', () => {
      expect(calculateSurgeFactor(50)).toBe(1.0);
      expect(calculateSurgeFactor(59)).toBe(1.0);
    });

    it('should calculate progressive surge', () => {
      expect(calculateSurgeFactor(70)).toBe(1.2);
      expect(calculateSurgeFactor(90)).toBe(1.5);
      expect(calculateSurgeFactor(110)).toBe(1.8);
    });

    it('should cap surge at 2.5x', () => {
      expect(calculateSurgeFactor(200)).toBe(2.5);
      expect(calculateSurgeFactor(300)).toBe(2.5);
    });

    it('should calculate price with surge', () => {
      const normalPrice = predictPrice(10, 20, 1.0);
      const surgePrice = predictPrice(10, 20, 1.5);

      expect(surgePrice).toBe(normalPrice * 1.5);
    });

    it('should apply vehicle multiplier', () => {
      const standardPrice = predictPrice(10, 20, 1.0, 1.0);
      const premiumPrice = predictPrice(10, 20, 1.0, 1.6);

      expect(premiumPrice).toBeGreaterThan(standardPrice);
      expect(premiumPrice).toBe(standardPrice * 1.6);
    });
  });

  describe('Driver Scoring', () => {
    interface DriverProfile {
      rating: number;
      totalRides: number;
      acceptanceRate: number;
      cancellationRate: number;
      distanceKm: number;
    }

    const calculateProximityScore = (distanceKm: number): number => {
      if (distanceKm <= 1) return 100;
      if (distanceKm <= 2) return 90;
      if (distanceKm <= 3) return 80;
      if (distanceKm <= 5) return 70;
      if (distanceKm <= 8) return 50;
      if (distanceKm <= 10) return 30;
      return Math.max(10, 30 - (distanceKm - 10) * 2);
    };

    const calculateExperienceScore = (totalRides: number): number => {
      if (totalRides >= 5000) return 100;
      if (totalRides >= 2000) return 90;
      if (totalRides >= 1000) return 80;
      if (totalRides >= 500) return 70;
      if (totalRides >= 100) return 60;
      if (totalRides >= 50) return 50;
      return Math.max(30, 30 + totalRides * 0.4);
    };

    const scoreDriver = (driver: DriverProfile): number => {
      const weights = {
        proximity: 0.3,
        rating: 0.25,
        acceptance: 0.15,
        experience: 0.15,
        reliability: 0.15,
      };

      const proximityScore = calculateProximityScore(driver.distanceKm);
      const ratingScore = (driver.rating / 5) * 100;
      const acceptanceScore = driver.acceptanceRate;
      const experienceScore = calculateExperienceScore(driver.totalRides);
      const reliabilityScore = 100 - driver.cancellationRate;

      return (
        proximityScore * weights.proximity +
        ratingScore * weights.rating +
        acceptanceScore * weights.acceptance +
        experienceScore * weights.experience +
        reliabilityScore * weights.reliability
      );
    };

    it('should calculate proximity score', () => {
      expect(calculateProximityScore(0.5)).toBe(100);
      expect(calculateProximityScore(2)).toBe(90);
      expect(calculateProximityScore(4)).toBe(70);
      expect(calculateProximityScore(15)).toBe(20);
    });

    it('should calculate experience score', () => {
      expect(calculateExperienceScore(5000)).toBe(100);
      expect(calculateExperienceScore(1000)).toBe(80);
      expect(calculateExperienceScore(100)).toBe(60);
      expect(calculateExperienceScore(10)).toBe(34);
    });

    it('should score driver correctly', () => {
      const excellentDriver: DriverProfile = {
        rating: 4.9,
        totalRides: 3000,
        acceptanceRate: 95,
        cancellationRate: 2,
        distanceKm: 1,
      };

      const score = scoreDriver(excellentDriver);
      expect(score).toBeGreaterThan(90);
    });

    it('should penalize low ratings', () => {
      const goodDriver: DriverProfile = {
        rating: 4.8,
        totalRides: 1000,
        acceptanceRate: 90,
        cancellationRate: 5,
        distanceKm: 2,
      };

      const badRatingDriver: DriverProfile = {
        ...goodDriver,
        rating: 3.5,
      };

      const goodScore = scoreDriver(goodDriver);
      const badScore = scoreDriver(badRatingDriver);

      expect(goodScore).toBeGreaterThan(badScore);
    });

    it('should prioritize closer drivers', () => {
      const baseDriver: DriverProfile = {
        rating: 4.5,
        totalRides: 500,
        acceptanceRate: 85,
        cancellationRate: 5,
        distanceKm: 1,
      };

      const farDriver: DriverProfile = {
        ...baseDriver,
        distanceKm: 8,
      };

      const closeScore = scoreDriver(baseDriver);
      const farScore = scoreDriver(farDriver);

      expect(closeScore).toBeGreaterThan(farScore);
    });
  });

  describe('Confidence Calculation', () => {
    const calculateConfidence = (
      dataPoints: number,
      hour: number,
      isWeekend: boolean
    ): number => {
      let confidence = 0.75;

      // More data = higher confidence
      if (dataPoints >= 1000) confidence += 0.1;
      else if (dataPoints >= 500) confidence += 0.05;

      // Rush hours are more predictable
      if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
        confidence += 0.05;
      }

      // Weekends are less predictable
      if (isWeekend) confidence -= 0.05;

      return Math.min(Math.max(confidence, 0.5), 0.95);
    };

    it('should increase confidence with more data', () => {
      const lowData = calculateConfidence(100, 12, false);
      const highData = calculateConfidence(1000, 12, false);

      expect(highData).toBeGreaterThan(lowData);
    });

    it('should increase confidence during rush hours', () => {
      const offPeakConfidence = calculateConfidence(500, 12, false);
      const rushHourConfidence = calculateConfidence(500, 8, false);

      expect(rushHourConfidence).toBeGreaterThan(offPeakConfidence);
    });

    it('should cap confidence at reasonable bounds', () => {
      const maxConfidence = calculateConfidence(10000, 8, false);
      const minConfidence = calculateConfidence(10, 23, true);

      expect(maxConfidence).toBeLessThanOrEqual(0.95);
      expect(minConfidence).toBeGreaterThanOrEqual(0.5);
    });
  });
});
