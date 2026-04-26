"""
Cohort Analysis Service
Analyze user retention, LTV, and cohort-based metrics
"""
from datetime import datetime, timedelta
from typing import Dict, Any, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, text
from ..models.analytics import AnalyticsEvent, DailyMetrics
from ..core.redis import CacheService
import logging

logger = logging.getLogger(__name__)


class CohortService:
    """Cohort analysis for users and drivers"""

    def __init__(self, db: AsyncSession, cache: CacheService):
        self.db = db
        self.cache = cache

    # ===========================================
    # USER RETENTION
    # ===========================================
    async def get_user_retention(
        self,
        cohort_type: str = "weekly",  # daily, weekly, monthly
        start_date: datetime = None,
        end_date: datetime = None,
        periods: int = 12
    ) -> Dict[str, Any]:
        """
        Calculate user retention by cohort
        Returns retention rates for each cohort over time
        """
        if not end_date:
            end_date = datetime.utcnow()
        if not start_date:
            start_date = end_date - timedelta(days=90)

        cache_key = self.cache.make_key(
            "retention", cohort_type, start_date.isoformat()[:10], str(periods)
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        # Get registration events
        reg_query = select(AnalyticsEvent).where(
            and_(
                AnalyticsEvent.event_type == "user_registered",
                AnalyticsEvent.timestamp >= start_date,
                AnalyticsEvent.timestamp <= end_date,
            )
        )
        reg_result = await self.db.execute(reg_query)
        registrations = reg_result.scalars().all()

        # Get ride events
        ride_query = select(AnalyticsEvent).where(
            and_(
                AnalyticsEvent.event_type.in_(["ride_completed", "ride_requested"]),
                AnalyticsEvent.timestamp >= start_date,
            )
        )
        ride_result = await self.db.execute(ride_query)
        ride_events = ride_result.scalars().all()

        # Group registrations by cohort period
        cohorts = self._group_by_period(registrations, cohort_type)

        # Calculate retention for each cohort
        retention_data = []
        for cohort_key, cohort_users in cohorts.items():
            user_ids = {e.user_id for e in cohort_users if e.user_id}
            cohort_size = len(user_ids)

            if cohort_size == 0:
                continue

            period_retention = []
            for period in range(periods):
                period_start, period_end = self._get_period_range(
                    cohort_key, period, cohort_type
                )

                # Count users who had activity in this period
                active_users = set()
                for event in ride_events:
                    if (event.user_id in user_ids and
                        period_start <= event.timestamp < period_end):
                        active_users.add(event.user_id)

                retention_rate = len(active_users) / cohort_size * 100

                period_retention.append({
                    "period": period,
                    "period_label": f"{cohort_type[0].upper()}{period}",
                    "active_users": len(active_users),
                    "retention_rate": round(retention_rate, 1),
                })

            retention_data.append({
                "cohort": cohort_key,
                "cohort_size": cohort_size,
                "retention": period_retention,
            })

        result = {
            "cohort_type": cohort_type,
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
            "periods": periods,
            "cohorts": retention_data,
            "summary": self._calculate_retention_summary(retention_data),
        }

        await self.cache.set(cache_key, result, ttl=3600)
        return result

    def _group_by_period(
        self, events: List[AnalyticsEvent], period_type: str
    ) -> Dict[str, List[AnalyticsEvent]]:
        """Group events by time period"""
        grouped = {}
        for event in events:
            if period_type == "daily":
                key = event.timestamp.strftime("%Y-%m-%d")
            elif period_type == "weekly":
                # Get Monday of the week
                monday = event.timestamp - timedelta(days=event.timestamp.weekday())
                key = monday.strftime("%Y-%m-%d")
            else:  # monthly
                key = event.timestamp.strftime("%Y-%m")

            if key not in grouped:
                grouped[key] = []
            grouped[key].append(event)

        return grouped

    def _get_period_range(
        self, cohort_key: str, period: int, period_type: str
    ) -> tuple:
        """Get start and end datetime for a period"""
        if period_type == "daily":
            base = datetime.strptime(cohort_key, "%Y-%m-%d")
            start = base + timedelta(days=period)
            end = start + timedelta(days=1)
        elif period_type == "weekly":
            base = datetime.strptime(cohort_key, "%Y-%m-%d")
            start = base + timedelta(weeks=period)
            end = start + timedelta(weeks=1)
        else:  # monthly
            base = datetime.strptime(cohort_key + "-01", "%Y-%m-%d")
            start = base.replace(month=base.month + period)
            # Handle month overflow
            if start.month > 12:
                start = start.replace(year=start.year + 1, month=start.month - 12)
            end = start.replace(month=start.month + 1) if start.month < 12 else \
                start.replace(year=start.year + 1, month=1)

        return start, end

    def _calculate_retention_summary(
        self, retention_data: List[Dict]
    ) -> Dict[str, Any]:
        """Calculate summary retention metrics"""
        if not retention_data:
            return {"avg_week1": 0, "avg_week4": 0, "avg_week12": 0}

        week1_rates = []
        week4_rates = []
        week12_rates = []

        for cohort in retention_data:
            for period in cohort["retention"]:
                if period["period"] == 1:
                    week1_rates.append(period["retention_rate"])
                elif period["period"] == 4:
                    week4_rates.append(period["retention_rate"])
                elif period["period"] == 12:
                    week12_rates.append(period["retention_rate"])

        return {
            "avg_week1": round(sum(week1_rates) / len(week1_rates), 1) if week1_rates else 0,
            "avg_week4": round(sum(week4_rates) / len(week4_rates), 1) if week4_rates else 0,
            "avg_week12": round(sum(week12_rates) / len(week12_rates), 1) if week12_rates else 0,
        }

    # ===========================================
    # LIFETIME VALUE (LTV)
    # ===========================================
    async def get_cohort_ltv(
        self,
        cohort_type: str = "monthly",
        start_date: datetime = None,
        months_to_analyze: int = 12
    ) -> Dict[str, Any]:
        """
        Calculate lifetime value by cohort
        Returns cumulative revenue per user over time
        """
        if not start_date:
            start_date = datetime.utcnow() - timedelta(days=365)

        cache_key = self.cache.make_key(
            "ltv", cohort_type, start_date.isoformat()[:10], str(months_to_analyze)
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        # Get user registrations
        reg_query = select(AnalyticsEvent).where(
            and_(
                AnalyticsEvent.event_type == "user_registered",
                AnalyticsEvent.timestamp >= start_date,
            )
        )
        reg_result = await self.db.execute(reg_query)
        registrations = reg_result.scalars().all()

        # Get payment events
        payment_query = select(AnalyticsEvent).where(
            and_(
                AnalyticsEvent.event_type == "payment_completed",
                AnalyticsEvent.timestamp >= start_date,
            )
        )
        payment_result = await self.db.execute(payment_query)
        payments = payment_result.scalars().all()

        # Group users by cohort
        cohorts = self._group_by_period(registrations, cohort_type)

        ltv_data = []
        for cohort_key, cohort_users in cohorts.items():
            user_ids = {e.user_id for e in cohort_users if e.user_id}
            cohort_size = len(user_ids)

            if cohort_size == 0:
                continue

            # Calculate cumulative revenue per period
            cumulative_revenue = 0
            period_ltv = []

            for period in range(months_to_analyze):
                period_start, period_end = self._get_period_range(
                    cohort_key, period, cohort_type
                )

                # Sum revenue for cohort users in this period
                period_revenue = 0
                for payment in payments:
                    if (payment.user_id in user_ids and
                        period_start <= payment.timestamp < period_end):
                        amount = payment.properties.get("amount", 0) if payment.properties else 0
                        period_revenue += amount / 100  # Convert from cents

                cumulative_revenue += period_revenue
                ltv_per_user = cumulative_revenue / cohort_size

                period_ltv.append({
                    "period": period,
                    "period_revenue": round(period_revenue, 2),
                    "cumulative_revenue": round(cumulative_revenue, 2),
                    "ltv_per_user": round(ltv_per_user, 2),
                })

            ltv_data.append({
                "cohort": cohort_key,
                "cohort_size": cohort_size,
                "total_revenue": round(cumulative_revenue, 2),
                "final_ltv": round(cumulative_revenue / cohort_size, 2),
                "ltv_progression": period_ltv,
            })

        result = {
            "cohort_type": cohort_type,
            "start_date": start_date.isoformat(),
            "months_analyzed": months_to_analyze,
            "cohorts": ltv_data,
            "summary": self._calculate_ltv_summary(ltv_data),
        }

        await self.cache.set(cache_key, result, ttl=3600)
        return result

    def _calculate_ltv_summary(self, ltv_data: List[Dict]) -> Dict[str, Any]:
        """Calculate summary LTV metrics"""
        if not ltv_data:
            return {"avg_ltv": 0, "total_users": 0, "total_revenue": 0}

        total_users = sum(c["cohort_size"] for c in ltv_data)
        total_revenue = sum(c["total_revenue"] for c in ltv_data)

        return {
            "avg_ltv": round(total_revenue / total_users, 2) if total_users > 0 else 0,
            "total_users": total_users,
            "total_revenue": round(total_revenue, 2),
        }

    # ===========================================
    # CHURN ANALYSIS
    # ===========================================
    async def get_churn_analysis(
        self,
        inactive_days: int = 30,
        start_date: datetime = None,
        end_date: datetime = None
    ) -> Dict[str, Any]:
        """
        Analyze user churn patterns
        A user is considered churned if inactive for inactive_days
        """
        if not end_date:
            end_date = datetime.utcnow()
        if not start_date:
            start_date = end_date - timedelta(days=180)

        cache_key = self.cache.make_key(
            "churn", str(inactive_days), start_date.isoformat()[:10]
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        # Get all ride events
        ride_query = select(AnalyticsEvent).where(
            and_(
                AnalyticsEvent.event_type.in_(["ride_completed", "ride_requested"]),
                AnalyticsEvent.timestamp >= start_date,
                AnalyticsEvent.timestamp <= end_date,
            )
        )
        ride_result = await self.db.execute(ride_query)
        ride_events = ride_result.scalars().all()

        # Track last activity per user
        user_last_activity: Dict[str, datetime] = {}
        user_first_activity: Dict[str, datetime] = {}

        for event in ride_events:
            if not event.user_id:
                continue

            if event.user_id not in user_first_activity:
                user_first_activity[event.user_id] = event.timestamp

            if (event.user_id not in user_last_activity or
                event.timestamp > user_last_activity[event.user_id]):
                user_last_activity[event.user_id] = event.timestamp

        # Classify users
        churned_users = []
        active_users = []
        at_risk_users = []

        cutoff = end_date - timedelta(days=inactive_days)
        at_risk_cutoff = end_date - timedelta(days=inactive_days // 2)

        for user_id, last_activity in user_last_activity.items():
            user_info = {
                "user_id": user_id,
                "last_activity": last_activity.isoformat(),
                "tenure_days": (last_activity - user_first_activity[user_id]).days,
            }

            if last_activity < cutoff:
                churned_users.append(user_info)
            elif last_activity < at_risk_cutoff:
                at_risk_users.append(user_info)
            else:
                active_users.append(user_info)

        total_users = len(user_last_activity)
        churn_rate = len(churned_users) / total_users * 100 if total_users > 0 else 0

        result = {
            "period": {
                "start": start_date.isoformat(),
                "end": end_date.isoformat(),
            },
            "inactive_threshold_days": inactive_days,
            "summary": {
                "total_users": total_users,
                "active_users": len(active_users),
                "at_risk_users": len(at_risk_users),
                "churned_users": len(churned_users),
                "churn_rate": round(churn_rate, 1),
            },
            "at_risk_user_ids": [u["user_id"] for u in at_risk_users[:100]],
            "recently_churned": sorted(
                churned_users, key=lambda x: x["last_activity"], reverse=True
            )[:50],
        }

        await self.cache.set(cache_key, result, ttl=3600)
        return result

    # ===========================================
    # FREQUENCY ANALYSIS
    # ===========================================
    async def get_frequency_analysis(
        self,
        start_date: datetime = None,
        end_date: datetime = None
    ) -> Dict[str, Any]:
        """
        Analyze ride frequency patterns
        Segments users by ride frequency
        """
        if not end_date:
            end_date = datetime.utcnow()
        if not start_date:
            start_date = end_date - timedelta(days=90)

        cache_key = self.cache.make_key(
            "frequency", start_date.isoformat()[:10], end_date.isoformat()[:10]
        )

        cached = await self.cache.get(cache_key)
        if cached:
            return cached

        # Get completed rides
        ride_query = select(AnalyticsEvent).where(
            and_(
                AnalyticsEvent.event_type == "ride_completed",
                AnalyticsEvent.timestamp >= start_date,
                AnalyticsEvent.timestamp <= end_date,
            )
        )
        ride_result = await self.db.execute(ride_query)
        rides = ride_result.scalars().all()

        # Count rides per user
        user_rides: Dict[str, int] = {}
        for ride in rides:
            if not ride.user_id:
                continue
            user_rides[ride.user_id] = user_rides.get(ride.user_id, 0) + 1

        # Segment users by frequency
        segments = {
            "power_users": [],     # 20+ rides
            "regular": [],         # 10-19 rides
            "occasional": [],      # 3-9 rides
            "light": [],           # 1-2 rides
        }

        for user_id, ride_count in user_rides.items():
            if ride_count >= 20:
                segments["power_users"].append(user_id)
            elif ride_count >= 10:
                segments["regular"].append(user_id)
            elif ride_count >= 3:
                segments["occasional"].append(user_id)
            else:
                segments["light"].append(user_id)

        total_users = len(user_rides)

        result = {
            "period": {
                "start": start_date.isoformat(),
                "end": end_date.isoformat(),
            },
            "total_users": total_users,
            "segments": {
                "power_users": {
                    "count": len(segments["power_users"]),
                    "percentage": round(len(segments["power_users"]) / max(total_users, 1) * 100, 1),
                    "definition": "20+ rides in period",
                },
                "regular": {
                    "count": len(segments["regular"]),
                    "percentage": round(len(segments["regular"]) / max(total_users, 1) * 100, 1),
                    "definition": "10-19 rides in period",
                },
                "occasional": {
                    "count": len(segments["occasional"]),
                    "percentage": round(len(segments["occasional"]) / max(total_users, 1) * 100, 1),
                    "definition": "3-9 rides in period",
                },
                "light": {
                    "count": len(segments["light"]),
                    "percentage": round(len(segments["light"]) / max(total_users, 1) * 100, 1),
                    "definition": "1-2 rides in period",
                },
            },
            "avg_rides_per_user": round(sum(user_rides.values()) / max(total_users, 1), 1),
        }

        await self.cache.set(cache_key, result, ttl=3600)
        return result
