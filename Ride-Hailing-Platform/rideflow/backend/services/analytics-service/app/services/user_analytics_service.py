from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, or_, case, desc, distinct
from ..models.users import User, UserActivity
from ..models.rides import Ride
from ..core.redis import CacheService
from ..schemas.users import (
    UserGrowthResponse,
    UserGrowthDataPoint,
    UserRetentionResponse,
    CohortRetentionData,
    UserActivityResponse,
    UserActivitySegment,
)
from ..schemas.analytics import PeriodResponse


class UserAnalyticsService:
    """Service for user-specific analytics"""

    def __init__(self, db: AsyncSession, cache: CacheService):
        self.db = db
        self.cache = cache

    async def get_user_growth(
        self, start_date: datetime, end_date: datetime, period_type: str = "day"
    ) -> UserGrowthResponse:
        """Get user growth over time"""
        cache_key = self.cache.make_key("user_growth", start_date, end_date, period_type)
        cached = await self.cache.get(cache_key)
        if cached:
            return UserGrowthResponse(**cached)

        # Determine date truncation
        if period_type == "week":
            date_trunc_expr = func.date_trunc("week", User.joined_at)
        elif period_type == "month":
            date_trunc_expr = func.date_trunc("month", User.joined_at)
        else:  # day
            date_trunc_expr = func.date_trunc("day", User.joined_at)

        # Get new users by period
        new_users_query = (
            select(
                date_trunc_expr.label("period"),
                func.count(User.id).label("new_users"),
            )
            .where(and_(User.joined_at >= start_date, User.joined_at <= end_date))
            .group_by("period")
            .order_by("period")
        )

        result = await self.db.execute(new_users_query)
        rows = result.all()

        # Get total users at start
        total_users_start_query = select(func.count(User.id)).where(
            User.joined_at < start_date
        )
        result = await self.db.execute(total_users_start_query)
        total_users = result.scalar() or 0

        data_points = []
        previous_total = total_users

        for row in rows:
            period_start = row.period
            new_users = row.new_users or 0
            total_users += new_users

            # Calculate period end
            if period_type == "day":
                period_end = period_start + timedelta(days=1)
            elif period_type == "week":
                period_end = period_start + timedelta(weeks=1)
            else:  # month
                if period_start.month == 12:
                    period_end = period_start.replace(
                        year=period_start.year + 1, month=1
                    )
                else:
                    period_end = period_start.replace(month=period_start.month + 1)

            # Calculate growth rate
            growth_rate = (
                round(((total_users - previous_total) / previous_total * 100), 2)
                if previous_total > 0
                else 0
            )

            data_points.append(
                UserGrowthDataPoint(
                    period_start=period_start,
                    period_end=period_end,
                    new_users=new_users,
                    total_users=total_users,
                    growth_rate=growth_rate,
                    churned_users=None,  # Could be calculated if we track churn
                )
            )

            previous_total = total_users

        # Calculate summary
        total_new_users = sum(dp.new_users for dp in data_points)
        avg_growth_rate = (
            round(sum(dp.growth_rate for dp in data_points) / len(data_points), 2)
            if data_points
            else 0
        )

        # Simple projection for next period
        projected = total_users + int(total_users * (avg_growth_rate / 100))

        summary = {
            "total_users": total_users,
            "new_users_in_period": total_new_users,
            "average_growth_rate": avg_growth_rate,
            "projected_next_month": projected,
        }

        response = UserGrowthResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            data_points=data_points,
            summary=summary,
        )

        await self.cache.set(cache_key, response.model_dump(), ttl=600)
        return response

    async def get_user_retention(
        self,
        start_date: datetime,
        end_date: datetime,
        cohort_period: str = "month",
        retention_periods: int = 6,
    ) -> UserRetentionResponse:
        """Get user retention by cohort"""
        cache_key = self.cache.make_key(
            "user_retention", start_date, end_date, cohort_period
        )
        cached = await self.cache.get(cache_key)
        if cached:
            return UserRetentionResponse(**cached)

        # Determine cohort grouping
        if cohort_period == "week":
            cohort_trunc = func.date_trunc("week", User.joined_at)
        else:  # month
            cohort_trunc = func.date_trunc("month", User.joined_at)

        # Get cohorts
        cohort_query = (
            select(
                cohort_trunc.label("cohort_period"),
                func.count(User.id).label("cohort_size"),
            )
            .where(and_(User.joined_at >= start_date, User.joined_at <= end_date))
            .group_by("cohort_period")
            .order_by("cohort_period")
        )

        result = await self.db.execute(cohort_query)
        cohort_rows = result.all()

        cohorts = []

        for cohort_row in cohort_rows[:10]:  # Limit to 10 cohorts
            cohort_date = cohort_row.cohort_period
            cohort_size = cohort_row.cohort_size

            # Get users in this cohort
            users_in_cohort_query = select(User.user_id).where(
                func.date_trunc(cohort_period, User.joined_at) == cohort_date
            )
            result = await self.db.execute(users_in_cohort_query)
            user_ids = [row[0] for row in result.all()]

            if not user_ids:
                continue

            # Calculate retention for each period
            retention_by_period = []

            for period in range(retention_periods):
                # Calculate period boundaries
                if cohort_period == "week":
                    period_start = cohort_date + timedelta(weeks=period)
                    period_end = period_start + timedelta(weeks=1)
                else:  # month
                    months_ahead = period
                    period_start = cohort_date
                    for _ in range(months_ahead):
                        if period_start.month == 12:
                            period_start = period_start.replace(
                                year=period_start.year + 1, month=1
                            )
                        else:
                            period_start = period_start.replace(
                                month=period_start.month + 1
                            )

                    if period_start.month == 12:
                        period_end = period_start.replace(
                            year=period_start.year + 1, month=1
                        )
                    else:
                        period_end = period_start.replace(month=period_start.month + 1)

                # Count active users in this period
                active_query = select(func.count(distinct(Ride.user_id))).where(
                    and_(
                        Ride.user_id.in_(user_ids),
                        Ride.created_at >= period_start,
                        Ride.created_at < period_end,
                    )
                )
                result = await self.db.execute(active_query)
                active_count = result.scalar() or 0

                percentage = (
                    round((active_count / cohort_size * 100), 2)
                    if cohort_size > 0
                    else 0
                )

                retention_by_period.append(
                    {
                        "period": period,
                        "retained": active_count,
                        "percentage": percentage,
                    }
                )

            cohorts.append(
                CohortRetentionData(
                    cohort_period=cohort_date,
                    cohort_size=cohort_size,
                    retention_by_period=retention_by_period,
                )
            )

        # Calculate overall retention metrics
        # This is a simplified calculation - in production you'd want more sophisticated retention logic
        overall_retention = {
            "day_1_retention": 0,
            "day_7_retention": 0,
            "day_30_retention": 0,
            "day_90_retention": 0,
        }

        # Calculate from cohort data if available
        if cohorts:
            # Average retention across cohorts for first few periods
            if len(cohorts[0].retention_by_period) > 0:
                overall_retention["day_1_retention"] = round(
                    sum(c.retention_by_period[0]["percentage"] for c in cohorts)
                    / len(cohorts),
                    2,
                )
            if len(cohorts[0].retention_by_period) > 1:
                overall_retention["day_7_retention"] = round(
                    sum(c.retention_by_period[1]["percentage"] for c in cohorts)
                    / len(cohorts),
                    2,
                )

        response = UserRetentionResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            cohorts=cohorts,
            overall_retention=overall_retention,
        )

        await self.cache.set(cache_key, response.model_dump(), ttl=600)
        return response

    async def get_user_activity(
        self, start_date: datetime, end_date: datetime
    ) -> UserActivityResponse:
        """Get user activity segmentation"""
        cache_key = self.cache.make_key("user_activity", start_date, end_date)
        cached = await self.cache.get(cache_key)
        if cached:
            return UserActivityResponse(**cached)

        # Get total users
        total_users_query = select(func.count(User.id))
        result = await self.db.execute(total_users_query)
        total_users = result.scalar() or 0

        # Get active users (users with rides in period)
        active_users_query = select(func.count(distinct(Ride.user_id))).where(
            and_(Ride.created_at >= start_date, Ride.created_at <= end_date)
        )
        result = await self.db.execute(active_users_query)
        active_users = result.scalar() or 0

        active_rate = (
            round((active_users / total_users * 100), 2) if total_users > 0 else 0
        )

        # Get user ride counts for segmentation
        user_rides_query = (
            select(
                Ride.user_id,
                func.count(Ride.id).label("ride_count"),
                func.sum(
                    case((Ride.status == "completed", Ride.total_amount), else_=0)
                ).label("total_spent"),
            )
            .where(
                and_(
                    Ride.created_at >= start_date,
                    Ride.created_at <= end_date,
                )
            )
            .group_by(Ride.user_id)
        )

        result = await self.db.execute(user_rides_query)
        user_data = result.all()

        # Segment users by activity level
        highly_active = []  # 10+ rides
        moderate = []  # 3-9 rides
        low = []  # 1-2 rides

        for row in user_data:
            ride_count = row.ride_count
            if ride_count >= 10:
                highly_active.append(row)
            elif ride_count >= 3:
                moderate.append(row)
            else:
                low.append(row)

        # Create segments
        segments = []

        def create_segment(name, users, criteria):
            if not users:
                return UserActivitySegment(
                    segment_name=name,
                    user_count=0,
                    percentage=0,
                    average_rides_per_user=0,
                    average_revenue_per_user=0,
                    criteria=criteria,
                )

            count = len(users)
            avg_rides = sum(u.ride_count for u in users) / count
            avg_revenue = sum(u.total_spent for u in users) / count / 100

            return UserActivitySegment(
                segment_name=name,
                user_count=count,
                percentage=round((count / active_users * 100), 2)
                if active_users > 0
                else 0,
                average_rides_per_user=round(avg_rides, 2),
                average_revenue_per_user=round(avg_revenue, 2),
                criteria=criteria,
            )

        segments.append(
            create_segment("highly_active", highly_active, "10 or more rides in period")
        )
        segments.append(
            create_segment("moderate", moderate, "3-9 rides in period")
        )
        segments.append(
            create_segment("low", low, "1-2 rides in period")
        )

        # Inactive users
        inactive_count = total_users - active_users
        segments.append(
            UserActivitySegment(
                segment_name="inactive",
                user_count=inactive_count,
                percentage=round((inactive_count / total_users * 100), 2)
                if total_users > 0
                else 0,
                average_rides_per_user=0,
                average_revenue_per_user=0,
                criteria="No rides in period",
            )
        )

        # Get daily active users
        daily_active_query = (
            select(
                func.date_trunc("day", Ride.created_at).label("date"),
                func.count(distinct(Ride.user_id)).label("active_users"),
            )
            .where(and_(Ride.created_at >= start_date, Ride.created_at <= end_date))
            .group_by("date")
            .order_by("date")
        )

        result = await self.db.execute(daily_active_query)
        daily_rows = result.all()

        daily_active_users = []
        for row in daily_rows:
            daily_active_users.append(
                {
                    "date": row.date.strftime("%Y-%m-%d"),
                    "active_users": row.active_users,
                    "percentage": round((row.active_users / total_users * 100), 2)
                    if total_users > 0
                    else 0,
                }
            )

        response = UserActivityResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            total_users=total_users,
            active_users=active_users,
            active_rate=active_rate,
            segments=segments,
            daily_active_users=daily_active_users,
            weekly_active_users=None,
            monthly_active_users=active_users,
        )

        await self.cache.set(cache_key, response.model_dump(), ttl=600)
        return response
