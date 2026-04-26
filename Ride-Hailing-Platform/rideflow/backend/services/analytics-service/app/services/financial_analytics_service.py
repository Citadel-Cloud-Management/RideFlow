from datetime import datetime, timedelta
from typing import Optional, Dict, Any, List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, or_, case, desc
from ..models.payments import Payment, DriverPayout
from ..models.rides import Ride
from ..models.drivers import Driver
from ..core.redis import CacheService
from ..schemas.financial import (
    RevenueSummaryResponse,
    RevenueByServiceResponse,
    ServiceTypeRevenue,
    PayoutSummaryResponse,
    PayoutDetails,
)
from ..schemas.analytics import PeriodResponse


class FinancialAnalyticsService:
    """Service for financial analytics"""

    def __init__(self, db: AsyncSession, cache: CacheService):
        self.db = db
        self.cache = cache

    async def get_revenue_summary(
        self, start_date: datetime, end_date: datetime
    ) -> RevenueSummaryResponse:
        """Get comprehensive revenue summary"""
        cache_key = self.cache.make_key("revenue_summary", start_date, end_date)
        cached = await self.cache.get(cache_key)
        if cached:
            return RevenueSummaryResponse(**cached)

        # Query payment data
        query = select(
            func.count(Payment.id).label("total_transactions"),
            func.sum(
                case((Payment.status == "completed", Payment.amount), else_=0)
            ).label("total_revenue"),
            func.sum(
                case(
                    (
                        and_(
                            Payment.status == "completed",
                            Payment.payment_type == "ride_fare",
                        ),
                        Payment.amount,
                    ),
                    else_=0,
                )
            ).label("total_fares"),
            func.sum(
                case(
                    (
                        and_(
                            Payment.status == "completed", Payment.payment_type == "tip"
                        ),
                        Payment.amount,
                    ),
                    else_=0,
                )
            ).label("total_tips"),
            func.sum(
                case((Payment.status == "completed", Payment.platform_fee), else_=0)
            ).label("total_fees"),
            func.sum(
                case(
                    (Payment.payment_type == "refund", Payment.amount), else_=0
                )
            ).label("total_refunds"),
            func.sum(
                case((Payment.status == "completed", Payment.driver_amount), else_=0)
            ).label("driver_payouts"),
        ).where(and_(Payment.created_at >= start_date, Payment.created_at <= end_date))

        result = await self.db.execute(query)
        row = result.first()

        if not row or row.total_transactions == 0:
            return self._empty_revenue_summary(start_date, end_date)

        total_revenue = row.total_revenue or 0
        platform_fees = row.total_fees or 0
        driver_payouts = row.driver_payouts or 0
        refunds = row.total_refunds or 0

        gross_revenue = total_revenue
        net_revenue = total_revenue - refunds

        avg_transaction = (
            round(total_revenue / row.total_transactions / 100, 2)
            if row.total_transactions > 0
            else 0
        )

        # Get daily revenue breakdown
        daily_query = (
            select(
                func.date_trunc("day", Payment.created_at).label("date"),
                func.sum(
                    case((Payment.status == "completed", Payment.amount), else_=0)
                ).label("revenue"),
                func.count(
                    case((Payment.status == "completed", Payment.id), else_=None)
                ).label("transactions"),
            )
            .where(
                and_(
                    Payment.created_at >= start_date,
                    Payment.created_at <= end_date,
                )
            )
            .group_by("date")
            .order_by("date")
        )

        result = await self.db.execute(daily_query)
        daily_rows = result.all()

        revenue_by_day = []
        for daily_row in daily_rows:
            revenue_by_day.append(
                {
                    "date": daily_row.date.strftime("%Y-%m-%d"),
                    "revenue": round((daily_row.revenue or 0) / 100, 2),
                    "transactions": daily_row.transactions or 0,
                }
            )

        response = RevenueSummaryResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            total_revenue=round(total_revenue / 100, 2),
            gross_revenue=round(gross_revenue / 100, 2),
            net_revenue=round(net_revenue / 100, 2),
            total_fares=round((row.total_fares or 0) / 100, 2),
            total_tips=round((row.total_tips or 0) / 100, 2),
            total_fees=round(platform_fees / 100, 2),
            total_refunds=round(refunds / 100, 2),
            driver_payouts=round(driver_payouts / 100, 2),
            platform_commission=round(platform_fees / 100, 2),
            average_transaction_value=avg_transaction,
            total_transactions=row.total_transactions or 0,
            revenue_by_day=revenue_by_day,
        )

        await self.cache.set(cache_key, response.model_dump(), ttl=300)
        return response

    async def get_revenue_by_service(
        self, start_date: datetime, end_date: datetime
    ) -> RevenueByServiceResponse:
        """Get revenue breakdown by service type"""
        cache_key = self.cache.make_key("revenue_by_service", start_date, end_date)
        cached = await self.cache.get(cache_key)
        if cached:
            return RevenueByServiceResponse(**cached)

        # Query revenue by ride type from Ride table
        query = (
            select(
                Ride.ride_type,
                func.count(
                    case((Ride.status == "completed", Ride.id), else_=None)
                ).label("total_rides"),
                func.sum(
                    case((Ride.status == "completed", Ride.total_amount), else_=0)
                ).label("total_revenue"),
                func.avg(
                    case((Ride.status == "completed", Ride.total_amount), else_=None)
                ).label("avg_fare"),
            )
            .where(
                and_(
                    Ride.created_at >= start_date,
                    Ride.created_at <= end_date,
                    Ride.ride_type.isnot(None),
                )
            )
            .group_by(Ride.ride_type)
            .order_by(desc("total_revenue"))
        )

        result = await self.db.execute(query)
        rows = result.all()

        # Calculate total revenue for percentages
        total_revenue = sum((row.total_revenue or 0) for row in rows)

        service_types = []
        highest_revenue_service = None
        highest_volume_service = None
        max_revenue = 0
        max_rides = 0

        for row in rows:
            revenue = row.total_revenue or 0
            rides = row.total_rides or 0

            service_type = ServiceTypeRevenue(
                service_type=row.ride_type or "unknown",
                total_revenue=round(revenue / 100, 2),
                total_rides=rides,
                average_fare=round((row.avg_fare or 0) / 100, 2),
                percentage_of_total=round((revenue / total_revenue * 100), 2)
                if total_revenue > 0
                else 0,
                growth_rate=None,  # Could calculate if we compare with previous period
            )

            service_types.append(service_type)

            # Track highest revenue and volume
            if revenue > max_revenue:
                max_revenue = revenue
                highest_revenue_service = row.ride_type

            if rides > max_rides:
                max_rides = rides
                highest_volume_service = row.ride_type

        summary = {
            "highest_revenue_service": highest_revenue_service or "N/A",
            "highest_volume_service": highest_volume_service or "N/A",
            "fastest_growing_service": "N/A",  # Would need historical comparison
        }

        response = RevenueByServiceResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            service_types=service_types,
            total_revenue=round(total_revenue / 100, 2),
            summary=summary,
        )

        await self.cache.set(cache_key, response.model_dump(), ttl=300)
        return response

    async def get_payout_summary(
        self, start_date: datetime, end_date: datetime, limit: int = 100
    ) -> PayoutSummaryResponse:
        """Get driver payout analytics"""
        cache_key = self.cache.make_key("payout_summary", start_date, end_date)
        cached = await self.cache.get(cache_key)
        if cached:
            return PayoutSummaryResponse(**cached)

        # Query payout summary
        summary_query = select(
            func.sum(DriverPayout.gross_earnings).label("total_gross"),
            func.sum(DriverPayout.platform_commission).label("total_commission"),
            func.sum(DriverPayout.net_payout).label("total_net"),
            func.sum(DriverPayout.total_tips).label("total_tips"),
            func.sum(DriverPayout.bonuses).label("total_bonuses"),
            func.count(distinct(DriverPayout.driver_id)).label("total_drivers"),
            func.sum(
                case((DriverPayout.status == "pending", DriverPayout.net_payout), else_=0)
            ).label("pending_amount"),
            func.sum(
                case(
                    (
                        DriverPayout.status.in_(["processing", "paid"]),
                        DriverPayout.net_payout,
                    ),
                    else_=0,
                )
            ).label("processed_amount"),
        ).where(
            and_(
                DriverPayout.period_start >= start_date,
                DriverPayout.period_end <= end_date,
            )
        )

        result = await self.db.execute(summary_query)
        summary_row = result.first()

        if not summary_row:
            return self._empty_payout_summary(start_date, end_date)

        total_gross = summary_row.total_gross or 0
        total_commission = summary_row.total_commission or 0
        total_net = summary_row.total_net or 0
        total_drivers = summary_row.total_drivers or 0

        avg_payout = (
            round(total_net / total_drivers / 100, 2) if total_drivers > 0 else 0
        )

        # Get individual payout records
        payouts_query = (
            select(
                DriverPayout.driver_id,
                Driver.name,
                DriverPayout.period_start,
                DriverPayout.period_end,
                DriverPayout.gross_earnings,
                DriverPayout.platform_commission,
                DriverPayout.net_payout,
                DriverPayout.total_rides,
                DriverPayout.total_tips,
                DriverPayout.bonuses,
                DriverPayout.adjustments,
                DriverPayout.status,
            )
            .select_from(DriverPayout)
            .outerjoin(Driver, DriverPayout.driver_id == Driver.driver_id)
            .where(
                and_(
                    DriverPayout.period_start >= start_date,
                    DriverPayout.period_end <= end_date,
                )
            )
            .order_by(desc(DriverPayout.net_payout))
            .limit(limit)
        )

        result = await self.db.execute(payouts_query)
        payout_rows = result.all()

        payouts = []
        for row in payout_rows:
            payouts.append(
                PayoutDetails(
                    driver_id=row.driver_id,
                    driver_name=row.name,
                    period_start=row.period_start,
                    period_end=row.period_end,
                    gross_earnings=round(row.gross_earnings / 100, 2),
                    platform_commission=round(row.platform_commission / 100, 2),
                    net_payout=round(row.net_payout / 100, 2),
                    total_rides=row.total_rides or 0,
                    total_tips=round((row.total_tips or 0) / 100, 2),
                    bonus_earnings=round((row.bonuses or 0) / 100, 2),
                    adjustments=round((row.adjustments or 0) / 100, 2),
                    status=row.status,
                )
            )

        # Calculate payout distribution
        payout_amounts = [p.net_payout for p in payouts]
        distribution_buckets = [
            ("$0-$500", 0, 500),
            ("$500-$1000", 500, 1000),
            ("$1000-$2000", 1000, 2000),
            ("$2000+", 2000, float("inf")),
        ]

        distribution = []
        for bucket_name, range_min, range_max in distribution_buckets:
            amounts_in_range = [
                a for a in payout_amounts if range_min <= a < range_max
            ]
            count = len(amounts_in_range)
            total_amount = sum(amounts_in_range)

            distribution.append(
                {
                    "range": bucket_name,
                    "count": count,
                    "percentage": round((count / len(payouts) * 100), 2)
                    if payouts
                    else 0,
                    "total_amount": round(total_amount, 2),
                }
            )

        response = PayoutSummaryResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            total_gross_earnings=round(total_gross / 100, 2),
            total_platform_commission=round(total_commission / 100, 2),
            total_net_payouts=round(total_net / 100, 2),
            total_tips=round((summary_row.total_tips or 0) / 100, 2),
            total_bonuses=round((summary_row.total_bonuses or 0) / 100, 2),
            average_payout_per_driver=avg_payout,
            total_drivers_paid=total_drivers,
            payouts=payouts,
            payout_distribution=distribution,
            pending_payouts=round((summary_row.pending_amount or 0) / 100, 2),
            processed_payouts=round((summary_row.processed_amount or 0) / 100, 2),
        )

        await self.cache.set(cache_key, response.model_dump(), ttl=300)
        return response

    def _empty_revenue_summary(
        self, start_date: datetime, end_date: datetime
    ) -> RevenueSummaryResponse:
        """Return empty revenue summary"""
        return RevenueSummaryResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            total_revenue=0,
            gross_revenue=0,
            net_revenue=0,
            total_fares=0,
            total_tips=0,
            total_fees=0,
            total_refunds=0,
            driver_payouts=0,
            platform_commission=0,
            average_transaction_value=0,
            total_transactions=0,
            revenue_by_day=[],
        )

    def _empty_payout_summary(
        self, start_date: datetime, end_date: datetime
    ) -> PayoutSummaryResponse:
        """Return empty payout summary"""
        return PayoutSummaryResponse(
            period=PeriodResponse(start=start_date, end=end_date),
            total_gross_earnings=0,
            total_platform_commission=0,
            total_net_payouts=0,
            total_tips=0,
            total_bonuses=0,
            average_payout_per_driver=0,
            total_drivers_paid=0,
            payouts=[],
            payout_distribution=[],
            pending_payouts=0,
            processed_payouts=0,
        )
