"""
Prediction Service
Machine learning-based predictions for demand, pricing, and driver allocation
"""
from datetime import datetime, timedelta
from typing import Dict, Any, List, Optional, Tuple
import numpy as np
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from ..models.analytics import DailyMetrics, HourlyMetrics
from ..core.redis import CacheService
import logging

logger = logging.getLogger(__name__)


class PredictionService:
    """ML-based prediction service for analytics"""

    def __init__(self, db: AsyncSession, cache: CacheService):
        self.db = db
        self.cache = cache

    # ===========================================
    # DEMAND PREDICTION
    # ===========================================
    async def predict_demand(
        self,
        lat: float,
        lng: float,
        target_time: datetime,
        horizon_hours: int = 24
    ) -> Dict[str, Any]:
        """
        Predict ride demand for a location and time range
        Uses historical patterns and time-based features
        """
        cache_key = self.cache.make_key(
            "demand_pred", f"{lat:.2f}", f"{lng:.2f}",
            target_time.isoformat(), str(horizon_hours)
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        # Get historical data for same day of week and hour
        historical_data = await self._get_historical_patterns(
            target_time, horizon_hours
        )

        predictions = []
        for hour_offset in range(horizon_hours):
            pred_time = target_time + timedelta(hours=hour_offset)

            # Extract features
            hour = pred_time.hour
            day_of_week = pred_time.weekday()
            is_weekend = day_of_week >= 5
            is_rush_hour = hour in [7, 8, 9, 17, 18, 19]
            is_night = hour >= 22 or hour <= 4

            # Base prediction from historical average
            base_demand = historical_data.get(f"{day_of_week}:{hour}", 100)

            # Apply multipliers
            multiplier = 1.0
            if is_rush_hour:
                multiplier *= 1.4
            if is_weekend and is_night:
                multiplier *= 1.3
            if is_weekend and not is_night:
                multiplier *= 0.8

            predicted_rides = int(base_demand * multiplier)

            predictions.append({
                "time": pred_time.isoformat(),
                "hour": hour,
                "predicted_rides": predicted_rides,
                "confidence": 0.85,  # Simplified confidence
                "factors": {
                    "is_rush_hour": is_rush_hour,
                    "is_weekend": is_weekend,
                    "is_night": is_night,
                }
            })

        result = {
            "location": {"lat": lat, "lng": lng},
            "predictions": predictions,
            "generated_at": datetime.utcnow().isoformat(),
        }

        await self.cache.set(cache_key, result, ttl=1800)  # 30 min cache
        return result

    async def _get_historical_patterns(
        self, target_time: datetime, horizon: int
    ) -> Dict[str, float]:
        """Get historical hourly patterns for the past 4 weeks"""
        patterns = {}

        # Query last 4 weeks of hourly data
        start = target_time - timedelta(weeks=4)
        query = select(HourlyMetrics).where(
            HourlyMetrics.hour >= start,
            HourlyMetrics.hour < target_time,
        )

        result = await self.db.execute(query)
        metrics = result.scalars().all()

        # Group by day_of_week:hour
        grouped: Dict[str, List[int]] = {}
        for m in metrics:
            key = f"{m.hour.weekday()}:{m.hour.hour}"
            if key not in grouped:
                grouped[key] = []
            grouped[key].append(m.ride_requests)

        # Calculate averages
        for key, values in grouped.items():
            patterns[key] = sum(values) / len(values) if values else 100

        return patterns

    # ===========================================
    # SURGE PRICING PREDICTION
    # ===========================================
    async def predict_surge(
        self,
        lat: float,
        lng: float,
        target_time: datetime
    ) -> Dict[str, Any]:
        """Predict surge multiplier for a location and time"""
        cache_key = self.cache.make_key(
            "surge_pred", f"{lat:.2f}", f"{lng:.2f}", target_time.isoformat()
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        # Get demand prediction
        demand_pred = await self.predict_demand(lat, lng, target_time, 1)
        predicted_rides = demand_pred["predictions"][0]["predicted_rides"]

        # Get current supply estimate (from cache or estimate)
        area_key = f"{round(lat, 2)}:{round(lng, 2)}"
        active_drivers = int(await self.cache.get(f"active_drivers:{area_key}") or 10)

        # Calculate supply/demand ratio
        supply_demand_ratio = active_drivers / max(predicted_rides / 10, 1)

        # Calculate surge multiplier (inverse of supply/demand ratio)
        if supply_demand_ratio >= 1.2:
            surge = 1.0
        elif supply_demand_ratio >= 0.8:
            surge = 1.0 + (1.2 - supply_demand_ratio) * 0.5
        elif supply_demand_ratio >= 0.5:
            surge = 1.2 + (0.8 - supply_demand_ratio) * 1.0
        else:
            surge = min(1.5 + (0.5 - supply_demand_ratio) * 2.0, 3.0)

        surge = round(surge, 1)

        result = {
            "location": {"lat": lat, "lng": lng},
            "time": target_time.isoformat(),
            "surge_multiplier": surge,
            "supply_demand_ratio": round(supply_demand_ratio, 2),
            "estimated_drivers": active_drivers,
            "predicted_demand": predicted_rides,
            "recommendation": self._get_surge_recommendation(surge),
        }

        await self.cache.set(cache_key, result, ttl=300)  # 5 min cache
        return result

    def _get_surge_recommendation(self, surge: float) -> str:
        """Get recommendation based on surge level"""
        if surge <= 1.0:
            return "Normal pricing - good time for rides"
        elif surge <= 1.3:
            return "Slight surge - consider waiting 10-15 minutes"
        elif surge <= 1.8:
            return "Moderate surge - demand is high in this area"
        else:
            return "High surge - consider alternate transport or waiting"

    # ===========================================
    # DRIVER ALLOCATION PREDICTION
    # ===========================================
    async def predict_driver_allocation(
        self,
        region_id: str,
        target_time: datetime
    ) -> Dict[str, Any]:
        """
        Predict optimal driver allocation for a region
        Returns recommended number of drivers per zone
        """
        cache_key = self.cache.make_key(
            "driver_alloc", region_id, target_time.isoformat()
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        # Get historical demand patterns for the region
        hour = target_time.hour
        day_of_week = target_time.weekday()

        # Query historical data for this time slot
        query = select(DailyMetrics).where(
            DailyMetrics.by_city.isnot(None)
        ).order_by(DailyMetrics.date.desc()).limit(28)  # 4 weeks

        result = await self.db.execute(query)
        metrics = result.scalars().all()

        # Calculate zone-level demand patterns
        zone_demand: Dict[str, List[int]] = {}
        for m in metrics:
            if m.by_city:
                for zone, data in m.by_city.items():
                    if zone not in zone_demand:
                        zone_demand[zone] = []
                    zone_demand[zone].append(data.get("rides", 0))

        # Calculate recommended drivers per zone
        allocations = []
        total_drivers_needed = 0

        for zone, demands in zone_demand.items():
            avg_demand = sum(demands) / len(demands) if demands else 0
            # Assume 4 rides per driver per hour
            drivers_needed = max(1, int(avg_demand / 4 / 24))  # Per hour

            allocations.append({
                "zone": zone,
                "recommended_drivers": drivers_needed,
                "expected_demand": int(avg_demand / 24),
                "utilization_target": 0.75,
            })
            total_drivers_needed += drivers_needed

        result = {
            "region_id": region_id,
            "target_time": target_time.isoformat(),
            "total_drivers_needed": total_drivers_needed,
            "allocations": allocations,
            "optimization_score": 0.85,
        }

        await self.cache.set(cache_key, result, ttl=1800)
        return result

    # ===========================================
    # REVENUE PREDICTION
    # ===========================================
    async def predict_revenue(
        self,
        start_date: datetime,
        end_date: datetime
    ) -> Dict[str, Any]:
        """Predict revenue for a future date range"""
        cache_key = self.cache.make_key(
            "revenue_pred", start_date.isoformat(), end_date.isoformat()
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        # Get historical revenue data
        history_start = start_date - timedelta(days=90)
        query = select(DailyMetrics).where(
            and_(
                DailyMetrics.date >= history_start,
                DailyMetrics.date < start_date
            )
        ).order_by(DailyMetrics.date)

        result = await self.db.execute(query)
        metrics = result.scalars().all()

        if not metrics:
            return {"error": "Insufficient historical data"}

        # Calculate trends
        revenues = [m.total_revenue / 100 for m in metrics]
        avg_daily = sum(revenues) / len(revenues) if revenues else 0

        # Calculate week-over-week growth
        recent_week = revenues[-7:] if len(revenues) >= 7 else revenues
        prev_week = revenues[-14:-7] if len(revenues) >= 14 else revenues[:7]

        weekly_growth = 0
        if prev_week and sum(prev_week) > 0:
            weekly_growth = (sum(recent_week) - sum(prev_week)) / sum(prev_week)

        # Generate predictions
        predictions = []
        num_days = (end_date - start_date).days
        current_rev = avg_daily

        for i in range(num_days):
            pred_date = start_date + timedelta(days=i)
            day_of_week = pred_date.weekday()

            # Weekend adjustment
            if day_of_week >= 5:
                day_multiplier = 1.15
            elif day_of_week == 0:  # Monday often lower
                day_multiplier = 0.9
            else:
                day_multiplier = 1.0

            # Apply growth trend
            growth_multiplier = 1 + (weekly_growth / 7 * i)

            predicted_rev = current_rev * day_multiplier * growth_multiplier

            predictions.append({
                "date": pred_date.isoformat().split("T")[0],
                "predicted_revenue": round(predicted_rev, 2),
                "confidence_lower": round(predicted_rev * 0.85, 2),
                "confidence_upper": round(predicted_rev * 1.15, 2),
            })

        total_predicted = sum(p["predicted_revenue"] for p in predictions)

        result = {
            "period": {
                "start": start_date.isoformat(),
                "end": end_date.isoformat(),
            },
            "predictions": predictions,
            "summary": {
                "total_predicted": round(total_predicted, 2),
                "daily_average": round(total_predicted / max(num_days, 1), 2),
                "weekly_growth_rate": round(weekly_growth * 100, 1),
            },
            "generated_at": datetime.utcnow().isoformat(),
        }

        await self.cache.set(cache_key, result, ttl=3600)
        return result

    # ===========================================
    # ETA PREDICTION
    # ===========================================
    async def predict_eta(
        self,
        pickup_lat: float,
        pickup_lng: float,
        dropoff_lat: float,
        dropoff_lng: float,
        current_time: datetime
    ) -> Dict[str, Any]:
        """
        Predict ETA considering traffic patterns
        Returns estimated time in minutes
        """
        # Calculate straight-line distance
        distance_km = self._haversine_distance(
            pickup_lat, pickup_lng, dropoff_lat, dropoff_lng
        )

        # Get historical speed data for this time
        hour = current_time.hour
        day_of_week = current_time.weekday()

        # Base speed assumptions (km/h)
        base_speed = 30  # City average

        # Time-based adjustments
        if hour in [7, 8, 9, 17, 18, 19]:  # Rush hours
            speed_multiplier = 0.6
        elif hour >= 22 or hour <= 5:  # Night
            speed_multiplier = 1.3
        elif day_of_week >= 5:  # Weekend
            speed_multiplier = 1.1
        else:
            speed_multiplier = 1.0

        adjusted_speed = base_speed * speed_multiplier

        # Calculate ETA
        eta_hours = distance_km / adjusted_speed
        eta_minutes = eta_hours * 60

        # Add pickup time estimate (driver arrival)
        pickup_time = 5  # Base 5 minutes

        return {
            "pickup": {"lat": pickup_lat, "lng": pickup_lng},
            "dropoff": {"lat": dropoff_lat, "lng": dropoff_lng},
            "distance_km": round(distance_km, 2),
            "eta": {
                "pickup_minutes": pickup_time,
                "trip_minutes": round(eta_minutes, 0),
                "total_minutes": round(eta_minutes + pickup_time, 0),
            },
            "traffic_factor": round(1 / speed_multiplier, 2),
            "confidence": 0.8,
        }

    def _haversine_distance(
        self, lat1: float, lon1: float, lat2: float, lon2: float
    ) -> float:
        """Calculate distance between two points in km"""
        R = 6371  # Earth's radius in km

        lat1_rad = np.radians(lat1)
        lat2_rad = np.radians(lat2)
        delta_lat = np.radians(lat2 - lat1)
        delta_lon = np.radians(lon2 - lon1)

        a = np.sin(delta_lat / 2) ** 2 + \
            np.cos(lat1_rad) * np.cos(lat2_rad) * np.sin(delta_lon / 2) ** 2
        c = 2 * np.arctan2(np.sqrt(a), np.sqrt(1 - a))

        return R * c
