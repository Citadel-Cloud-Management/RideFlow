from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, or_, case, extract, text
from ..models.rides import Ride
from ..core.redis import CacheService
from ..schemas.rides import (
    RideSummaryResponse,
    RideByPeriodResponse,
    RideByPeriodItem,
    RideByRegionResponse,
    RegionRideData,
    PeakHoursResponse,
    PeakHourData,
)
from ..schemas.analytics import PeriodResponse


class RideAnalyticsService:
    """Service for ride-specific analytics"""

    def __init__(self, db: AsyncSession, cache: CacheService):
        self.db = db
        self.cache = cache

    async def get_ride_summary(
        self, start_date: datetime, end_date: datetime
    ) -> RideSummaryResponse:
        """Get summary of rides for a date range"""
        cache_key = self.cache.make_key("ride_summary", start_date, end_date)
        cached = await self.cache.get(cache_key)
        if cached:
            return RideSummaryResponse(**cached)

        # Query aggregated ride data
        query = select(
            func.count(Ride.id).label("total_rides"),
            func.sum(case((Ride.status == "completed", 1), else_=0)).label(
                "completed_rides"
            ),
            func.sum(case((Ride.status == "cancelled", 1), else_=0)).label(
                "cancelled_rides"
            ),
            func.sum(
                case((Ride.status.in_(["in_progress", "accepted"]), 1), else_=0)
            ).label("in_progress_rides"),
            func.sum(
                case((Ride.status == "completed", Ride.total_amount), else_=0)
            ).label("total_revenue"),
            func.avg(
                case((Ride.status == "completed", Ride.total_amount), else_=None)
            ).label("avg_fare"),
            func.avg(
                case(
                    (Ride.status == "completed", Ride.actual_duration_minutes),
                    else_=None,
                )
            ).label("avg_duration"),
            func.avg(
                case((Ride.status == "completed", Ride.actual_distance_km), else_=None)
            ).label("avg_distance"),
            func.sum(
                case((Ride.status == "completed", Ride.actual_distance_km), else_=0)
            ).label("total_distance"),
        ).where(and_(Ride.created_at >= start_date, Ride.created_at <= end_date))

        result = await self.db.execute(query)
        row = result.first()

        if not row or row.total_rides == 0:
            return self._empty_ride_summary(start_date, end_date)

        total_rides = row.total_rides or 0
        completed_rides = row.completed_rides or 0
        cancelled_rides = row.cancelled_rides or 0

        summary = RideSummaryResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            total_rides=total_rides,
            completed_rides=completed_rides,
            cancelled_rides=cancelled_rides,
            in_progress_rides=row.in_progress_rides or 0,
            completion_rate=round((completed_rides / total_rides * 100), 2)
            if total_rides > 0
            else 0,
            cancellation_rate=round((cancelled_rides / total_rides * 100), 2)
            if total_rides > 0
            else 0,
            total_revenue=(row.total_revenue or 0) / 100,  # Convert from cents
            average_fare=round((row.avg_fare or 0) / 100, 2),
            average_duration_minutes=round(row.avg_duration or 0, 2),
            average_distance_km=round(row.avg_distance or 0, 2),
            total_distance_km=round(row.total_distance or 0, 2),
        )

        # Cache the result
        await self.cache.set(cache_key, summary.model_dump(), ttl=300)
        return summary

    async def get_rides_by_period(
        self, start_date: datetime, end_date: datetime, period_type: str = "day"
    ) -> RideByPeriodResponse:
        """Get rides grouped by time period"""
        cache_key = self.cache.make_key(
            "rides_by_period", start_date, end_date, period_type
        )
        cached = await self.cache.get(cache_key)
        if cached:
            return RideByPeriodResponse(**cached)

        # Determine the date truncation format based on period type
        if period_type == "hour":
            trunc_format = "YYYY-MM-DD HH24:00:00"
            interval = timedelta(hours=1)
        elif period_type == "day":
            trunc_format = "YYYY-MM-DD"
            interval = timedelta(days=1)
        elif period_type == "week":
            # PostgreSQL specific: date_trunc to week
            trunc_format = None  # We'll use date_trunc function
            interval = timedelta(weeks=1)
        else:  # month
            trunc_format = "YYYY-MM-01"
            interval = timedelta(days=30)

        # Build the query with appropriate date truncation
        if period_type == "week":
            date_trunc_expr = func.date_trunc("week", Ride.created_at)
        else:
            date_trunc_expr = func.date_trunc(period_type, Ride.created_at)

        query = (
            select(
                date_trunc_expr.label("period"),
                func.count(Ride.id).label("total_rides"),
                func.sum(case((Ride.status == "completed", 1), else_=0)).label(
                    "completed_rides"
                ),
                func.sum(case((Ride.status == "cancelled", 1), else_=0)).label(
                    "cancelled_rides"
                ),
                func.sum(
                    case((Ride.status == "completed", Ride.total_amount), else_=0)
                ).label("revenue"),
                func.avg(
                    case((Ride.status == "completed", Ride.total_amount), else_=None)
                ).label("avg_fare"),
            )
            .where(and_(Ride.created_at >= start_date, Ride.created_at <= end_date))
            .group_by("period")
            .order_by("period")
        )

        result = await self.db.execute(query)
        rows = result.all()

        # Build period items
        period_items = []
        for row in rows:
            period_start = row.period
            if period_type == "hour":
                period_end = period_start + timedelta(hours=1)
            elif period_type == "day":
                period_end = period_start + timedelta(days=1)
            elif period_type == "week":
                period_end = period_start + timedelta(weeks=1)
            else:  # month
                # Handle month-end properly
                if period_start.month == 12:
                    period_end = period_start.replace(year=period_start.year + 1, month=1)
                else:
                    period_end = period_start.replace(month=period_start.month + 1)

            period_items.append(
                RideByPeriodItem(
                    period_start=period_start,
                    period_end=period_end,
                    total_rides=row.total_rides or 0,
                    completed_rides=row.completed_rides or 0,
                    cancelled_rides=row.cancelled_rides or 0,
                    revenue=(row.revenue or 0) / 100,
                    average_fare=round((row.avg_fare or 0) / 100, 2),
                )
            )

        # Get summary for the entire period
        summary = await self.get_ride_summary(start_date, end_date)

        response = RideByPeriodResponse(
            period_type=period_type, data=period_items, summary=summary
        )

        await self.cache.set(cache_key, response.model_dump(), ttl=300)
        return response

    async def get_rides_by_region(
        self, start_date: datetime, end_date: datetime
    ) -> RideByRegionResponse:
        """Get rides grouped by geographic region"""
        cache_key = self.cache.make_key("rides_by_region", start_date, end_date)
        cached = await self.cache.get(cache_key)
        if cached:
            return RideByRegionResponse(**cached)

        # Query rides by pickup region
        query = (
            select(
                Ride.pickup_region_id,
                Ride.pickup_city,
                func.avg(Ride.pickup_lat).label("avg_lat"),
                func.avg(Ride.pickup_lng).label("avg_lng"),
                func.count(Ride.id).label("total_rides"),
                func.sum(case((Ride.status == "completed", 1), else_=0)).label(
                    "completed_rides"
                ),
                func.sum(case((Ride.status == "cancelled", 1), else_=0)).label(
                    "cancelled_rides"
                ),
                func.sum(
                    case((Ride.status == "completed", Ride.total_amount), else_=0)
                ).label("revenue"),
                func.avg(
                    case((Ride.status == "completed", Ride.total_amount), else_=None)
                ).label("avg_fare"),
            )
            .where(
                and_(
                    Ride.created_at >= start_date,
                    Ride.created_at <= end_date,
                    Ride.pickup_region_id.isnot(None),
                )
            )
            .group_by(Ride.pickup_region_id, Ride.pickup_city)
            .order_by(func.count(Ride.id).desc())
        )

        result = await self.db.execute(query)
        rows = result.all()

        # Calculate total rides for market share
        total_rides_all_regions = sum(row.total_rides for row in rows)

        regions = []
        for row in rows:
            regions.append(
                RegionRideData(
                    region_id=row.pickup_region_id or "unknown",
                    region_name=row.pickup_city or "Unknown",
                    latitude=float(row.avg_lat) if row.avg_lat else None,
                    longitude=float(row.avg_lng) if row.avg_lng else None,
                    total_rides=row.total_rides or 0,
                    completed_rides=row.completed_rides or 0,
                    cancelled_rides=row.cancelled_rides or 0,
                    revenue=(row.revenue or 0) / 100,
                    average_fare=round((row.avg_fare or 0) / 100, 2),
                    market_share_percentage=round(
                        (row.total_rides / total_rides_all_regions * 100), 2
                    )
                    if total_rides_all_regions > 0
                    else 0,
                )
            )

        response = RideByRegionResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            regions=regions,
            total_regions=len(regions),
        )

        await self.cache.set(cache_key, response.model_dump(), ttl=300)
        return response

    async def get_peak_hours(
        self, start_date: datetime, end_date: datetime
    ) -> PeakHoursResponse:
        """Analyze peak usage hours"""
        cache_key = self.cache.make_key("peak_hours", start_date, end_date)
        cached = await self.cache.get(cache_key)
        if cached:
            return PeakHoursResponse(**cached)

        # Query rides by hour of day
        query = select(
            extract("hour", Ride.created_at).label("hour"),
            extract("dow", Ride.created_at).label("day_of_week"),  # 0=Sunday
            func.count(Ride.id).label("total_rides"),
            func.avg(Ride.wait_time_seconds).label("avg_wait_time"),
            func.sum(case((Ride.surge_multiplier > 1.0, 1), else_=0)).label(
                "surge_rides"
            ),
        ).where(and_(Ride.created_at >= start_date, Ride.created_at <= end_date))

        # Group by hour for hourly breakdown
        hourly_query = query.group_by("hour").order_by("hour")
        result = await self.db.execute(hourly_query)
        hourly_rows = result.all()

        # Calculate average rides per hour
        total_rides = sum(row.total_rides for row in hourly_rows)
        avg_rides_per_hour = total_rides / 24 if hourly_rows else 0

        hourly_breakdown = []
        for row in hourly_rows:
            total_rides_hour = row.total_rides or 0
            surge_rides = row.surge_rides or 0

            hourly_breakdown.append(
                PeakHourData(
                    hour=int(row.hour),
                    day_of_week=None,
                    total_rides=total_rides_hour,
                    average_rides=round(total_rides_hour, 2),
                    peak_demand_multiplier=round(
                        total_rides_hour / avg_rides_per_hour, 2
                    )
                    if avg_rides_per_hour > 0
                    else 1.0,
                    average_wait_time_seconds=round(row.avg_wait_time or 0, 2),
                    surge_frequency_percentage=round(
                        (surge_rides / total_rides_hour * 100), 2
                    )
                    if total_rides_hour > 0
                    else 0,
                )
            )

        # Determine peak and low hours
        sorted_by_demand = sorted(
            hourly_breakdown, key=lambda x: x.total_rides, reverse=True
        )
        peak_hours = [h.hour for h in sorted_by_demand[:6]]  # Top 6 hours
        lowest_hours = [h.hour for h in sorted_by_demand[-6:]]  # Bottom 6 hours

        # Get weekly pattern (hour + day of week)
        weekly_query = (
            select(
                extract("hour", Ride.created_at).label("hour"),
                extract("dow", Ride.created_at).label("day_of_week"),
                func.count(Ride.id).label("total_rides"),
                func.avg(Ride.wait_time_seconds).label("avg_wait_time"),
                func.sum(case((Ride.surge_multiplier > 1.0, 1), else_=0)).label(
                    "surge_rides"
                ),
            )
            .where(and_(Ride.created_at >= start_date, Ride.created_at <= end_date))
            .group_by("hour", "day_of_week")
            .order_by("day_of_week", "hour")
        )

        result = await self.db.execute(weekly_query)
        weekly_rows = result.all()

        weekly_pattern = []
        for row in weekly_rows[:50]:  # Limit to avoid huge response
            total_rides_hour = row.total_rides or 0
            surge_rides = row.surge_rides or 0

            weekly_pattern.append(
                PeakHourData(
                    hour=int(row.hour),
                    day_of_week=int(row.day_of_week),
                    total_rides=total_rides_hour,
                    average_rides=round(total_rides_hour, 2),
                    peak_demand_multiplier=round(
                        total_rides_hour / avg_rides_per_hour, 2
                    )
                    if avg_rides_per_hour > 0
                    else 1.0,
                    average_wait_time_seconds=round(row.avg_wait_time or 0, 2),
                    surge_frequency_percentage=round(
                        (surge_rides / total_rides_hour * 100), 2
                    )
                    if total_rides_hour > 0
                    else 0,
                )
            )

        response = PeakHoursResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            hourly_breakdown=hourly_breakdown,
            peak_hours=peak_hours,
            lowest_demand_hours=lowest_hours,
            weekly_pattern=weekly_pattern if weekly_pattern else None,
        )

        await self.cache.set(cache_key, response.model_dump(), ttl=600)
        return response

    def _empty_ride_summary(
        self, start_date: datetime, end_date: datetime
    ) -> RideSummaryResponse:
        """Return empty summary when no data"""
        return RideSummaryResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            total_rides=0,
            completed_rides=0,
            cancelled_rides=0,
            in_progress_rides=0,
            completion_rate=0,
            cancellation_rate=0,
            total_revenue=0,
            average_fare=0,
            average_duration_minutes=0,
            average_distance_km=0,
            total_distance_km=0,
        )
