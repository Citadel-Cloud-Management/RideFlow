from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, or_, case, desc
from ..models.drivers import Driver, DriverSession
from ..models.rides import Ride
from ..models.payments import DriverPayout
from ..core.redis import CacheService
from ..schemas.drivers import (
    DriverPerformanceResponse,
    DriverPerformanceMetric,
    DriverEarningsResponse,
    EarningsDistributionBucket,
    DriverUtilizationResponse,
    DriverUtilizationMetric,
)
from ..schemas.analytics import PeriodResponse


class DriverAnalyticsService:
    """Service for driver-specific analytics"""

    def __init__(self, db: AsyncSession, cache: CacheService):
        self.db = db
        self.cache = cache

    async def get_driver_performance(
        self,
        start_date: datetime,
        end_date: datetime,
        limit: int = 100,
        min_rides: int = 1,
    ) -> DriverPerformanceResponse:
        """Get driver performance metrics"""
        cache_key = self.cache.make_key(
            "driver_performance", start_date, end_date, limit
        )
        cached = await self.cache.get(cache_key)
        if cached:
            return DriverPerformanceResponse(**cached)

        # Subquery for ride statistics per driver
        ride_stats = (
            select(
                Ride.driver_id,
                func.count(Ride.id).label("total_rides"),
                func.sum(case((Ride.status == "completed", 1), else_=0)).label(
                    "completed_rides"
                ),
                func.sum(case((Ride.status == "cancelled", 1), else_=0)).label(
                    "cancelled_rides"
                ),
                func.avg(Ride.wait_time_seconds).label("avg_response_time"),
                func.sum(
                    case((Ride.status == "completed", Ride.driver_earnings), else_=0)
                ).label("total_earnings"),
                func.sum(
                    case((Ride.status == "completed", Ride.tip_amount), else_=0)
                ).label("total_tips"),
                func.avg(
                    case((Ride.driver_rating.isnot(None), Ride.driver_rating), else_=None)
                ).label("avg_rating"),
                func.count(Ride.driver_rating).label("rating_count"),
            )
            .where(
                and_(
                    Ride.created_at >= start_date,
                    Ride.created_at <= end_date,
                    Ride.driver_id.isnot(None),
                )
            )
            .group_by(Ride.driver_id)
            .having(func.count(Ride.id) >= min_rides)
        ).subquery()

        # Subquery for driver session hours
        session_stats = (
            select(
                DriverSession.driver_id,
                func.sum(DriverSession.duration_hours).label("total_online_hours"),
            )
            .where(
                and_(
                    DriverSession.session_start >= start_date,
                    DriverSession.session_start <= end_date,
                )
            )
            .group_by(DriverSession.driver_id)
        ).subquery()

        # Main query joining driver info with stats
        query = (
            select(
                Driver.driver_id,
                Driver.name,
                ride_stats.c.total_rides,
                ride_stats.c.completed_rides,
                ride_stats.c.cancelled_rides,
                Driver.acceptance_rate,
                ride_stats.c.avg_rating,
                ride_stats.c.rating_count,
                ride_stats.c.avg_response_time,
                session_stats.c.total_online_hours,
                ride_stats.c.total_earnings,
                ride_stats.c.total_tips,
            )
            .select_from(Driver)
            .join(ride_stats, Driver.driver_id == ride_stats.c.driver_id)
            .outerjoin(session_stats, Driver.driver_id == session_stats.c.driver_id)
            .order_by(desc(ride_stats.c.total_rides))
            .limit(limit)
        )

        result = await self.db.execute(query)
        rows = result.all()

        drivers = []
        total_acceptance = 0
        total_rating = 0
        total_earnings = 0
        total_hours = 0
        count_with_rating = 0
        count_with_hours = 0

        for row in rows:
            total_rides = row.total_rides or 0
            completed_rides = row.completed_rides or 0
            cancelled_rides = row.cancelled_rides or 0
            earnings = (row.total_earnings or 0) + (row.total_tips or 0)
            online_hours = row.total_online_hours or 0

            cancellation_rate = (
                round((cancelled_rides / total_rides * 100), 2) if total_rides > 0 else 0
            )
            earnings_per_hour = (
                round(earnings / 100 / online_hours, 2) if online_hours > 0 else 0
            )

            driver_metric = DriverPerformanceMetric(
                driver_id=row.driver_id,
                driver_name=row.name,
                total_rides=total_rides,
                completed_rides=completed_rides,
                cancelled_rides=cancelled_rides,
                acceptance_rate=round(row.acceptance_rate or 0, 2),
                cancellation_rate=cancellation_rate,
                average_rating=round(row.avg_rating or 0, 2),
                total_rating_count=row.rating_count or 0,
                average_response_time_seconds=round(row.avg_response_time or 0, 2),
                online_hours=round(online_hours, 2),
                total_earnings=round(earnings / 100, 2),
                earnings_per_hour=earnings_per_hour,
            )

            drivers.append(driver_metric)

            # Accumulate for averages
            total_acceptance += row.acceptance_rate or 0
            if row.avg_rating:
                total_rating += row.avg_rating
                count_with_rating += 1
            total_earnings += earnings
            if online_hours > 0:
                total_hours += online_hours
                count_with_hours += 1

        # Calculate summary
        num_drivers = len(drivers)
        summary = {
            "average_acceptance_rate": round(total_acceptance / num_drivers, 2)
            if num_drivers > 0
            else 0,
            "average_rating": round(total_rating / count_with_rating, 2)
            if count_with_rating > 0
            else 0,
            "average_earnings_per_hour": round(
                total_earnings / 100 / total_hours, 2
            )
            if total_hours > 0
            else 0,
            "total_active_drivers": num_drivers,
        }

        response = DriverPerformanceResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            drivers=drivers,
            total_drivers=num_drivers,
            summary=summary,
        )

        await self.cache.set(cache_key, response.model_dump(), ttl=300)
        return response

    async def get_driver_earnings(
        self, start_date: datetime, end_date: datetime
    ) -> DriverEarningsResponse:
        """Get driver earnings distribution"""
        cache_key = self.cache.make_key("driver_earnings", start_date, end_date)
        cached = await self.cache.get(cache_key)
        if cached:
            return DriverEarningsResponse(**cached)

        # Get earnings per driver
        query = (
            select(
                Ride.driver_id,
                func.sum(
                    case((Ride.status == "completed", Ride.driver_earnings), else_=0)
                ).label("total_earnings"),
                func.sum(
                    case((Ride.status == "completed", Ride.tip_amount), else_=0)
                ).label("total_tips"),
                func.count(
                    case((Ride.status == "completed", 1), else_=None)
                ).label("completed_rides"),
            )
            .where(
                and_(
                    Ride.created_at >= start_date,
                    Ride.created_at <= end_date,
                    Ride.driver_id.isnot(None),
                )
            )
            .group_by(Ride.driver_id)
        )

        result = await self.db.execute(query)
        rows = result.all()

        # Calculate total earnings (driver_earnings + tips) for each driver
        driver_earnings_list = []
        for row in rows:
            total = (row.total_earnings or 0) + (row.total_tips or 0)
            driver_earnings_list.append(total / 100)  # Convert to dollars

        if not driver_earnings_list:
            return self._empty_earnings_response(start_date, end_date)

        # Sort earnings
        driver_earnings_list.sort()

        # Calculate distribution buckets
        buckets = [
            (0, 500),
            (500, 1000),
            (1000, 2000),
            (2000, 5000),
            (5000, float("inf")),
        ]

        distribution = []
        total_drivers = len(driver_earnings_list)

        for range_min, range_max in buckets:
            drivers_in_range = [
                e for e in driver_earnings_list if range_min <= e < range_max
            ]
            count = len(drivers_in_range)
            avg_earnings = sum(drivers_in_range) / count if count > 0 else 0

            distribution.append(
                EarningsDistributionBucket(
                    range_min=range_min,
                    range_max=range_max if range_max != float("inf") else 999999,
                    driver_count=count,
                    percentage=round((count / total_drivers * 100), 2)
                    if total_drivers > 0
                    else 0,
                    average_earnings=round(avg_earnings, 2),
                )
            )

        # Calculate summary statistics
        total_earnings_sum = sum(driver_earnings_list)
        average_earnings = total_earnings_sum / total_drivers
        median_earnings = driver_earnings_list[total_drivers // 2]
        top_10_idx = int(total_drivers * 0.9)
        bottom_10_idx = int(total_drivers * 0.1)

        summary = {
            "total_earnings": round(total_earnings_sum, 2),
            "average_earnings": round(average_earnings, 2),
            "median_earnings": round(median_earnings, 2),
            "top_10_percent_threshold": round(driver_earnings_list[top_10_idx], 2)
            if top_10_idx < total_drivers
            else 0,
            "bottom_10_percent_threshold": round(
                driver_earnings_list[bottom_10_idx], 2
            )
            if bottom_10_idx > 0
            else 0,
        }

        # Get top 10 earners with details
        top_earners_query = (
            select(
                Ride.driver_id,
                Driver.name,
                func.count(
                    case((Ride.status == "completed", 1), else_=None)
                ).label("completed_rides"),
                func.sum(
                    case((Ride.status == "completed", Ride.driver_earnings), else_=0)
                ).label("earnings"),
                func.sum(
                    case((Ride.status == "completed", Ride.tip_amount), else_=0)
                ).label("tips"),
                func.avg(
                    case((Ride.driver_rating.isnot(None), Ride.driver_rating), else_=None)
                ).label("avg_rating"),
                func.avg(Ride.wait_time_seconds).label("avg_response_time"),
            )
            .select_from(Ride)
            .outerjoin(Driver, Ride.driver_id == Driver.driver_id)
            .where(
                and_(
                    Ride.created_at >= start_date,
                    Ride.created_at <= end_date,
                    Ride.driver_id.isnot(None),
                )
            )
            .group_by(Ride.driver_id, Driver.name)
            .order_by(
                desc(
                    func.sum(
                        case(
                            (Ride.status == "completed", Ride.driver_earnings), else_=0
                        )
                    )
                    + func.sum(
                        case((Ride.status == "completed", Ride.tip_amount), else_=0)
                    )
                )
            )
            .limit(10)
        )

        result = await self.db.execute(top_earners_query)
        top_rows = result.all()

        top_earners = []
        for row in top_rows:
            total_earnings = (row.earnings or 0) + (row.tips or 0)
            top_earners.append(
                DriverPerformanceMetric(
                    driver_id=row.driver_id,
                    driver_name=row.name,
                    total_rides=row.completed_rides or 0,
                    completed_rides=row.completed_rides or 0,
                    cancelled_rides=0,
                    acceptance_rate=0,
                    cancellation_rate=0,
                    average_rating=round(row.avg_rating or 0, 2),
                    total_rating_count=0,
                    average_response_time_seconds=round(row.avg_response_time or 0, 2),
                    online_hours=0,
                    total_earnings=round(total_earnings / 100, 2),
                    earnings_per_hour=0,
                )
            )

        response = DriverEarningsResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            distribution=distribution,
            summary=summary,
            top_earners=top_earners,
        )

        await self.cache.set(cache_key, response.model_dump(), ttl=300)
        return response

    async def get_driver_utilization(
        self, start_date: datetime, end_date: datetime, limit: int = 100
    ) -> DriverUtilizationResponse:
        """Get driver utilization rates"""
        cache_key = self.cache.make_key("driver_utilization", start_date, end_date)
        cached = await self.cache.get(cache_key)
        if cached:
            return DriverUtilizationResponse(**cached)

        # Get session and ride data per driver
        query = (
            select(
                DriverSession.driver_id,
                Driver.name,
                func.sum(DriverSession.duration_hours).label("total_online_hours"),
                func.sum(DriverSession.active_ride_hours).label("total_ride_hours"),
                func.sum(DriverSession.idle_hours).label("total_idle_hours"),
                func.sum(DriverSession.rides_completed).label("total_rides"),
                func.sum(DriverSession.earnings).label("total_earnings"),
            )
            .select_from(DriverSession)
            .outerjoin(Driver, DriverSession.driver_id == Driver.driver_id)
            .where(
                and_(
                    DriverSession.session_start >= start_date,
                    DriverSession.session_start <= end_date,
                )
            )
            .group_by(DriverSession.driver_id, Driver.name)
            .having(func.sum(DriverSession.duration_hours) > 0)
            .order_by(desc(func.sum(DriverSession.duration_hours)))
            .limit(limit)
        )

        result = await self.db.execute(query)
        rows = result.all()

        drivers = []
        total_online = 0
        total_ride_hours = 0
        total_rides = 0

        for row in rows:
            online_hours = row.total_online_hours or 0
            ride_hours = row.total_ride_hours or 0
            idle_hours = row.total_idle_hours or 0
            rides = row.total_rides or 0
            earnings = row.total_earnings or 0

            utilization_rate = (
                round((ride_hours / online_hours * 100), 2) if online_hours > 0 else 0
            )
            rides_per_hour = (
                round(rides / online_hours, 2) if online_hours > 0 else 0
            )
            earnings_per_hour = (
                round(earnings / 100 / online_hours, 2) if online_hours > 0 else 0
            )

            drivers.append(
                DriverUtilizationMetric(
                    driver_id=row.driver_id,
                    driver_name=row.name,
                    total_online_hours=round(online_hours, 2),
                    total_ride_hours=round(ride_hours, 2),
                    utilization_rate=utilization_rate,
                    idle_hours=round(idle_hours, 2),
                    total_rides=rides,
                    rides_per_hour=rides_per_hour,
                    earnings_per_online_hour=earnings_per_hour,
                )
            )

            total_online += online_hours
            total_ride_hours += ride_hours
            total_rides += rides

        # Calculate summary
        num_drivers = len(drivers)
        avg_utilization = (
            round((total_ride_hours / total_online * 100), 2) if total_online > 0 else 0
        )
        avg_rides_per_hour = (
            round(total_rides / total_online, 2) if total_online > 0 else 0
        )

        summary = {
            "average_utilization_rate": avg_utilization,
            "total_online_hours": round(total_online, 2),
            "total_ride_hours": round(total_ride_hours, 2),
            "average_rides_per_hour": avg_rides_per_hour,
        }

        # Calculate utilization distribution
        utilization_ranges = [
            ("0-20%", 0, 20),
            ("20-40%", 20, 40),
            ("40-60%", 40, 60),
            ("60-80%", 60, 80),
            ("80-100%", 80, 100),
        ]

        distribution = []
        for range_name, range_min, range_max in utilization_ranges:
            count = sum(
                1
                for d in drivers
                if range_min <= d.utilization_rate < range_max
            )
            distribution.append(
                {
                    "range": range_name,
                    "count": count,
                    "percentage": round((count / num_drivers * 100), 2)
                    if num_drivers > 0
                    else 0,
                }
            )

        response = DriverUtilizationResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            drivers=drivers,
            summary=summary,
            utilization_distribution=distribution,
        )

        await self.cache.set(cache_key, response.model_dump(), ttl=300)
        return response

    def _empty_earnings_response(
        self, start_date: datetime, end_date: datetime
    ) -> DriverEarningsResponse:
        """Return empty earnings response"""
        return DriverEarningsResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            distribution=[],
            summary={
                "total_earnings": 0,
                "average_earnings": 0,
                "median_earnings": 0,
                "top_10_percent_threshold": 0,
                "bottom_10_percent_threshold": 0,
            },
            top_earners=[],
        )
