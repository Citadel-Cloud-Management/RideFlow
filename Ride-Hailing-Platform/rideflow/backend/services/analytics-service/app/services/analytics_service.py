from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from sqlalchemy.dialects.postgresql import insert
import pandas as pd
from ..models.analytics import AnalyticsEvent, DailyMetrics, HourlyMetrics
from ..core.redis import CacheService


class AnalyticsService:
    """Analytics service for processing and querying metrics"""

    def __init__(self, db: AsyncSession, cache: CacheService):
        self.db = db
        self.cache = cache

    # ===========================================
    # EVENT TRACKING
    # ===========================================
    async def track_event(
        self,
        event_type: str,
        event_source: str,
        user_id: Optional[str] = None,
        driver_id: Optional[str] = None,
        ride_id: Optional[str] = None,
        properties: Optional[Dict[str, Any]] = None,
    ) -> str:
        """Track an analytics event"""
        event = AnalyticsEvent(
            event_type=event_type,
            event_source=event_source,
            user_id=user_id,
            driver_id=driver_id,
            ride_id=ride_id,
            properties=properties or {},
            timestamp=datetime.utcnow(),
        )
        self.db.add(event)
        await self.db.flush()
        return str(event.id)

    # ===========================================
    # DASHBOARD METRICS
    # ===========================================
    async def get_dashboard_metrics(
        self, start_date: datetime, end_date: datetime
    ) -> Dict[str, Any]:
        """Get dashboard overview metrics"""
        cache_key = self.cache.make_key(
            "dashboard", start_date.isoformat(), end_date.isoformat()
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        # Query daily metrics
        query = select(DailyMetrics).where(
            and_(DailyMetrics.date >= start_date, DailyMetrics.date <= end_date)
        )
        result = await self.db.execute(query)
        metrics = result.scalars().all()

        if not metrics:
            return self._empty_dashboard_metrics()

        # Aggregate metrics
        total_rides = sum(m.total_rides for m in metrics)
        completed_rides = sum(m.completed_rides for m in metrics)
        cancelled_rides = sum(m.cancelled_rides for m in metrics)
        total_revenue = sum(m.total_revenue for m in metrics)
        new_users = sum(m.new_users for m in metrics)
        new_drivers = sum(m.new_drivers for m in metrics)

        dashboard = {
            "period": {"start": start_date.isoformat(), "end": end_date.isoformat()},
            "rides": {
                "total": total_rides,
                "completed": completed_rides,
                "cancelled": cancelled_rides,
                "completion_rate": round(completed_rides / total_rides * 100, 1)
                if total_rides > 0
                else 0,
            },
            "revenue": {
                "total": total_revenue / 100,  # Convert from smallest unit
                "average_fare": round(total_revenue / completed_rides / 100, 2)
                if completed_rides > 0
                else 0,
                "tips": sum(m.total_tips for m in metrics) / 100,
                "refunds": sum(m.total_refunds for m in metrics) / 100,
            },
            "users": {
                "new_users": new_users,
                "active_users": max(m.active_users for m in metrics),
                "new_drivers": new_drivers,
                "active_drivers": max(m.active_drivers for m in metrics),
            },
            "performance": {
                "average_wait_time": round(
                    sum(m.average_wait_time for m in metrics) / len(metrics), 1
                ),
                "average_ride_duration": round(
                    sum(m.average_ride_duration for m in metrics) / len(metrics), 1
                ),
                "average_driver_rating": round(
                    sum(m.average_driver_rating for m in metrics) / len(metrics), 2
                ),
            },
        }

        await self.cache.set(cache_key, dashboard, ttl=300)
        return dashboard

    async def get_realtime_metrics(self) -> Dict[str, Any]:
        """Get real-time metrics for the current hour"""
        cache_key = self.cache.make_key("realtime", datetime.utcnow().hour)

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        current_hour = datetime.utcnow().replace(minute=0, second=0, microsecond=0)

        query = select(HourlyMetrics).where(HourlyMetrics.hour == current_hour)
        result = await self.db.execute(query)
        metric = result.scalar_one_or_none()

        if not metric:
            return self._empty_realtime_metrics()

        realtime = {
            "hour": current_hour.isoformat(),
            "rides": {
                "requests": metric.ride_requests,
                "completed": metric.completed_rides,
                "cancelled": metric.cancelled_rides,
            },
            "revenue": metric.revenue / 100,
            "supply_demand": {
                "active_drivers": metric.active_drivers,
                "active_riders": metric.active_riders,
                "surge_multiplier": metric.surge_multiplier,
            },
            "performance": {
                "average_wait_time": round(metric.average_wait_time, 1),
                "average_match_time": round(metric.average_match_time, 1),
            },
        }

        await self.cache.set(cache_key, realtime, ttl=60)
        return realtime

    # ===========================================
    # RIDE ANALYTICS
    # ===========================================
    async def get_ride_analytics(
        self,
        start_date: datetime,
        end_date: datetime,
        group_by: str = "day",
    ) -> Dict[str, Any]:
        """Get ride analytics with time series data"""
        cache_key = self.cache.make_key(
            "rides", start_date.isoformat(), end_date.isoformat(), group_by
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        query = select(DailyMetrics).where(
            and_(DailyMetrics.date >= start_date, DailyMetrics.date <= end_date)
        ).order_by(DailyMetrics.date)

        result = await self.db.execute(query)
        metrics = result.scalars().all()

        time_series = []
        for m in metrics:
            time_series.append({
                "date": m.date.isoformat(),
                "total": m.total_rides,
                "completed": m.completed_rides,
                "cancelled": m.cancelled_rides,
            })

        # Aggregate by vehicle type
        vehicle_breakdown = {}
        for m in metrics:
            if m.by_vehicle_type:
                for vtype, count in m.by_vehicle_type.items():
                    vehicle_breakdown[vtype] = vehicle_breakdown.get(vtype, 0) + count

        analytics = {
            "time_series": time_series,
            "by_vehicle_type": vehicle_breakdown,
            "summary": {
                "total_rides": sum(m.total_rides for m in metrics),
                "completion_rate": round(
                    sum(m.completed_rides for m in metrics)
                    / max(sum(m.total_rides for m in metrics), 1)
                    * 100,
                    1,
                ),
                "average_duration": round(
                    sum(m.average_ride_duration for m in metrics) / max(len(metrics), 1),
                    1,
                ),
                "average_distance": round(
                    sum(m.average_ride_distance for m in metrics) / max(len(metrics), 1),
                    2,
                ),
            },
        }

        await self.cache.set(cache_key, analytics, ttl=300)
        return analytics

    # ===========================================
    # REVENUE ANALYTICS
    # ===========================================
    async def get_revenue_analytics(
        self,
        start_date: datetime,
        end_date: datetime,
    ) -> Dict[str, Any]:
        """Get revenue analytics"""
        cache_key = self.cache.make_key(
            "revenue", start_date.isoformat(), end_date.isoformat()
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        query = select(DailyMetrics).where(
            and_(DailyMetrics.date >= start_date, DailyMetrics.date <= end_date)
        ).order_by(DailyMetrics.date)

        result = await self.db.execute(query)
        metrics = result.scalars().all()

        time_series = []
        for m in metrics:
            time_series.append({
                "date": m.date.isoformat(),
                "revenue": m.total_revenue / 100,
                "fares": m.total_fares / 100,
                "tips": m.total_tips / 100,
                "refunds": m.total_refunds / 100,
            })

        total_revenue = sum(m.total_revenue for m in metrics)
        total_fares = sum(m.total_fares for m in metrics)
        completed_rides = sum(m.completed_rides for m in metrics)

        analytics = {
            "time_series": time_series,
            "summary": {
                "total_revenue": total_revenue / 100,
                "total_fares": total_fares / 100,
                "total_tips": sum(m.total_tips for m in metrics) / 100,
                "total_refunds": sum(m.total_refunds for m in metrics) / 100,
                "average_fare": round(total_fares / max(completed_rides, 1) / 100, 2),
                "revenue_per_ride": round(total_revenue / max(completed_rides, 1) / 100, 2),
            },
        }

        await self.cache.set(cache_key, analytics, ttl=300)
        return analytics

    # ===========================================
    # DRIVER ANALYTICS
    # ===========================================
    async def get_driver_analytics(
        self,
        start_date: datetime,
        end_date: datetime,
    ) -> Dict[str, Any]:
        """Get driver performance analytics"""
        cache_key = self.cache.make_key(
            "drivers", start_date.isoformat(), end_date.isoformat()
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        query = select(DailyMetrics).where(
            and_(DailyMetrics.date >= start_date, DailyMetrics.date <= end_date)
        )

        result = await self.db.execute(query)
        metrics = result.scalars().all()

        analytics = {
            "summary": {
                "total_new_drivers": sum(m.new_drivers for m in metrics),
                "max_active_drivers": max((m.active_drivers for m in metrics), default=0),
                "average_rating": round(
                    sum(m.average_driver_rating for m in metrics) / max(len(metrics), 1),
                    2,
                ),
                "average_acceptance_rate": round(
                    sum(m.average_acceptance_rate for m in metrics)
                    / max(len(metrics), 1)
                    * 100,
                    1,
                ),
            },
        }

        await self.cache.set(cache_key, analytics, ttl=300)
        return analytics

    # ===========================================
    # USER ANALYTICS
    # ===========================================
    async def get_user_analytics(
        self,
        start_date: datetime,
        end_date: datetime,
    ) -> Dict[str, Any]:
        """Get user analytics"""
        cache_key = self.cache.make_key(
            "users", start_date.isoformat(), end_date.isoformat()
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        query = select(DailyMetrics).where(
            and_(DailyMetrics.date >= start_date, DailyMetrics.date <= end_date)
        ).order_by(DailyMetrics.date)

        result = await self.db.execute(query)
        metrics = result.scalars().all()

        time_series = []
        for m in metrics:
            time_series.append({
                "date": m.date.isoformat(),
                "new_users": m.new_users,
                "active_users": m.active_users,
            })

        analytics = {
            "time_series": time_series,
            "summary": {
                "total_new_users": sum(m.new_users for m in metrics),
                "max_active_users": max((m.active_users for m in metrics), default=0),
                "average_daily_active": round(
                    sum(m.active_users for m in metrics) / max(len(metrics), 1), 0
                ),
            },
        }

        await self.cache.set(cache_key, analytics, ttl=300)
        return analytics

    # ===========================================
    # GEOGRAPHIC ANALYTICS
    # ===========================================
    async def get_geographic_analytics(
        self,
        start_date: datetime,
        end_date: datetime,
    ) -> Dict[str, Any]:
        """Get geographic breakdown of rides"""
        cache_key = self.cache.make_key(
            "geo", start_date.isoformat(), end_date.isoformat()
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        query = select(DailyMetrics).where(
            and_(DailyMetrics.date >= start_date, DailyMetrics.date <= end_date)
        )

        result = await self.db.execute(query)
        metrics = result.scalars().all()

        # Aggregate by city
        city_breakdown = {}
        for m in metrics:
            if m.by_city:
                for city, data in m.by_city.items():
                    if city not in city_breakdown:
                        city_breakdown[city] = {"rides": 0, "revenue": 0}
                    city_breakdown[city]["rides"] += data.get("rides", 0)
                    city_breakdown[city]["revenue"] += data.get("revenue", 0)

        analytics = {
            "by_city": city_breakdown,
        }

        await self.cache.set(cache_key, analytics, ttl=300)
        return analytics

    # ===========================================
    # HELPERS
    # ===========================================
    def _empty_dashboard_metrics(self) -> Dict[str, Any]:
        return {
            "rides": {"total": 0, "completed": 0, "cancelled": 0, "completion_rate": 0},
            "revenue": {"total": 0, "average_fare": 0, "tips": 0, "refunds": 0},
            "users": {"new_users": 0, "active_users": 0, "new_drivers": 0, "active_drivers": 0},
            "performance": {"average_wait_time": 0, "average_ride_duration": 0, "average_driver_rating": 0},
        }

    def _empty_realtime_metrics(self) -> Dict[str, Any]:
        return {
            "rides": {"requests": 0, "completed": 0, "cancelled": 0},
            "revenue": 0,
            "supply_demand": {"active_drivers": 0, "active_riders": 0, "surge_multiplier": 1.0},
            "performance": {"average_wait_time": 0, "average_match_time": 0},
        }
