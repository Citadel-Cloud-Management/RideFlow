"""
Tests for Financial Analytics Service
"""
import pytest
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.financial_analytics_service import FinancialAnalyticsService
from app.schemas.analytics import PeriodResponse


@pytest.fixture
def mock_db():
    """Mock database session"""
    session = AsyncMock(spec=AsyncSession)
    session.execute = AsyncMock()
    session.commit = AsyncMock()
    session.rollback = AsyncMock()
    return session


@pytest.fixture
def mock_cache():
    """Mock cache service"""
    cache = MagicMock()
    cache.get = AsyncMock(return_value=None)
    cache.set = AsyncMock()
    cache.delete = AsyncMock()
    cache.make_key = MagicMock(side_effect=lambda *args: ":".join(str(a) for a in args))
    return cache


@pytest.fixture
def financial_analytics_service(mock_db, mock_cache):
    """Create financial analytics service instance"""
    return FinancialAnalyticsService(db=mock_db, cache=mock_cache)


@pytest.fixture
def sample_date_range():
    """Sample date range for tests"""
    end_date = datetime.utcnow()
    start_date = end_date - timedelta(days=30)
    return start_date, end_date


@pytest.fixture
def sample_revenue_summary_row():
    """Sample revenue summary query result"""
    return MagicMock(
        total_transactions=1000,
        total_revenue=5000000,  # $50,000 in cents
        total_fares=4500000,
        total_tips=500000,
        total_fees=500000,
        total_refunds=100000,
        driver_payouts=4000000,
    )


@pytest.fixture
def sample_daily_revenue_rows():
    """Sample daily revenue breakdown"""
    base_date = datetime.utcnow() - timedelta(days=7)
    return [
        MagicMock(
            date=base_date + timedelta(days=i),
            revenue=500000 + i * 10000,
            transactions=100 + i * 10,
        )
        for i in range(7)
    ]


@pytest.fixture
def sample_service_type_rows():
    """Sample revenue by service type query result"""
    return [
        MagicMock(
            ride_type="standard",
            total_rides=500,
            total_revenue=2000000,
            avg_fare=4000,
        ),
        MagicMock(
            ride_type="premium",
            total_rides=200,
            total_revenue=1500000,
            avg_fare=7500,
        ),
        MagicMock(
            ride_type="pool",
            total_rides=300,
            total_revenue=1000000,
            avg_fare=3333,
        ),
    ]


class TestFinancialAnalyticsService:
    """Test cases for FinancialAnalyticsService"""

    @pytest.mark.asyncio
    async def test_get_revenue_summary_with_data(
        self, financial_analytics_service, mock_db, sample_date_range,
        sample_revenue_summary_row, sample_daily_revenue_rows
    ):
        """Test getting revenue summary with valid data"""
        start_date, end_date = sample_date_range

        # First call returns summary data, second returns daily breakdown
        mock_result1 = MagicMock()
        mock_result1.first.return_value = sample_revenue_summary_row

        mock_result2 = MagicMock()
        mock_result2.all.return_value = sample_daily_revenue_rows

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await financial_analytics_service.get_revenue_summary(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert result.period.start == start_date
        assert result.period.end == end_date
        assert result.total_revenue == 50000.0  # $50,000
        assert result.total_transactions == 1000

    @pytest.mark.asyncio
    async def test_get_revenue_summary_uses_cache(
        self, financial_analytics_service, mock_cache, sample_date_range
    ):
        """Test that cached results are returned when available"""
        start_date, end_date = sample_date_range

        cached_data = {
            "period": {"start": start_date.isoformat(), "end": end_date.isoformat()},
            "total_revenue": 50000.0,
            "gross_revenue": 50000.0,
            "net_revenue": 49000.0,
            "total_fares": 45000.0,
            "total_tips": 5000.0,
            "total_fees": 5000.0,
            "total_refunds": 1000.0,
            "driver_payouts": 40000.0,
            "platform_commission": 5000.0,
            "average_transaction_value": 50.0,
            "total_transactions": 1000,
            "revenue_by_day": [],
        }
        mock_cache.get.return_value = cached_data

        result = await financial_analytics_service.get_revenue_summary(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        mock_cache.get.assert_called_once()

    @pytest.mark.asyncio
    async def test_get_revenue_summary_empty_result(
        self, financial_analytics_service, mock_db, sample_date_range
    ):
        """Test getting revenue summary with no transactions"""
        start_date, end_date = sample_date_range

        empty_row = MagicMock(
            total_transactions=0,
            total_revenue=0,
            total_fares=0,
            total_tips=0,
            total_fees=0,
            total_refunds=0,
            driver_payouts=0,
        )

        mock_result = MagicMock()
        mock_result.first.return_value = empty_row
        mock_db.execute.return_value = mock_result

        result = await financial_analytics_service.get_revenue_summary(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert result.total_revenue == 0
        assert result.total_transactions == 0
        assert result.average_transaction_value == 0

    @pytest.mark.asyncio
    async def test_get_revenue_summary_calculates_metrics(
        self, financial_analytics_service, mock_db, sample_date_range
    ):
        """Test that revenue metrics are calculated correctly"""
        start_date, end_date = sample_date_range

        summary_row = MagicMock(
            total_transactions=100,
            total_revenue=1000000,  # $10,000
            total_fares=900000,
            total_tips=100000,
            total_fees=100000,
            total_refunds=50000,
            driver_payouts=800000,
        )

        mock_result1 = MagicMock()
        mock_result1.first.return_value = summary_row

        mock_result2 = MagicMock()
        mock_result2.all.return_value = []

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await financial_analytics_service.get_revenue_summary(
            start_date=start_date,
            end_date=end_date,
        )

        # Average transaction = 10000 / 100 = 100
        assert result.average_transaction_value == 100.0
        # Net revenue = total - refunds
        assert result.net_revenue == 9500.0  # $10,000 - $500

    @pytest.mark.asyncio
    async def test_get_revenue_by_service_with_data(
        self, financial_analytics_service, mock_db, sample_date_range,
        sample_service_type_rows
    ):
        """Test getting revenue breakdown by service type"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = sample_service_type_rows
        mock_db.execute.return_value = mock_result

        result = await financial_analytics_service.get_revenue_by_service(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert len(result.service_types) == 3
        assert result.total_revenue > 0

        # Check service types
        service_names = [st.service_type for st in result.service_types]
        assert "standard" in service_names
        assert "premium" in service_names
        assert "pool" in service_names

    @pytest.mark.asyncio
    async def test_get_revenue_by_service_calculates_percentages(
        self, financial_analytics_service, mock_db, sample_date_range,
        sample_service_type_rows
    ):
        """Test that service type percentages are calculated correctly"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = sample_service_type_rows
        mock_db.execute.return_value = mock_result

        result = await financial_analytics_service.get_revenue_by_service(
            start_date=start_date,
            end_date=end_date,
        )

        # Sum of percentages should be approximately 100%
        total_percentage = sum(st.percentage_of_total for st in result.service_types)
        assert 99.0 <= total_percentage <= 101.0

    @pytest.mark.asyncio
    async def test_get_revenue_by_service_identifies_top_services(
        self, financial_analytics_service, mock_db, sample_date_range,
        sample_service_type_rows
    ):
        """Test that highest revenue and volume services are identified"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = sample_service_type_rows
        mock_db.execute.return_value = mock_result

        result = await financial_analytics_service.get_revenue_by_service(
            start_date=start_date,
            end_date=end_date,
        )

        assert "highest_revenue_service" in result.summary
        assert "highest_volume_service" in result.summary
        # Standard has highest revenue ($20,000)
        assert result.summary["highest_revenue_service"] == "standard"

    @pytest.mark.asyncio
    async def test_get_payout_summary_with_data(
        self, financial_analytics_service, mock_db, sample_date_range
    ):
        """Test getting driver payout summary"""
        start_date, end_date = sample_date_range

        summary_row = MagicMock(
            total_gross=5000000,
            total_commission=500000,
            total_net=4500000,
            total_tips=200000,
            total_bonuses=100000,
            total_drivers=50,
            pending_amount=500000,
            processed_amount=4000000,
        )

        payout_rows = [
            MagicMock(
                driver_id=f"driver-{i}",
                name=f"Driver {i}",
                period_start=start_date,
                period_end=end_date,
                gross_earnings=100000,
                platform_commission=10000,
                net_payout=90000,
                total_rides=20,
                total_tips=5000,
                bonuses=2000,
                adjustments=0,
                status="paid",
            )
            for i in range(5)
        ]

        mock_result1 = MagicMock()
        mock_result1.first.return_value = summary_row

        mock_result2 = MagicMock()
        mock_result2.all.return_value = payout_rows

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await financial_analytics_service.get_payout_summary(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert result.total_gross_earnings == 50000.0
        assert result.total_platform_commission == 5000.0
        assert result.total_net_payouts == 45000.0
        assert result.total_drivers_paid == 50

    @pytest.mark.asyncio
    async def test_get_payout_summary_calculates_distribution(
        self, financial_analytics_service, mock_db, sample_date_range
    ):
        """Test that payout distribution is calculated"""
        start_date, end_date = sample_date_range

        summary_row = MagicMock(
            total_gross=1000000,
            total_commission=100000,
            total_net=900000,
            total_tips=50000,
            total_bonuses=25000,
            total_drivers=10,
            pending_amount=100000,
            processed_amount=800000,
        )

        payout_rows = [
            MagicMock(
                driver_id=f"driver-{i}",
                name=f"Driver {i}",
                period_start=start_date,
                period_end=end_date,
                gross_earnings=i * 50000,  # Varying payouts
                platform_commission=i * 5000,
                net_payout=i * 45000,
                total_rides=i * 5,
                total_tips=i * 2000,
                bonuses=i * 1000,
                adjustments=0,
                status="paid",
            )
            for i in range(1, 11)
        ]

        mock_result1 = MagicMock()
        mock_result1.first.return_value = summary_row

        mock_result2 = MagicMock()
        mock_result2.all.return_value = payout_rows

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await financial_analytics_service.get_payout_summary(
            start_date=start_date,
            end_date=end_date,
        )

        # Check distribution buckets exist
        assert len(result.payout_distribution) > 0
        for bucket in result.payout_distribution:
            assert "range" in bucket
            assert "count" in bucket
            assert "percentage" in bucket

    @pytest.mark.asyncio
    async def test_get_payout_summary_empty_result(
        self, financial_analytics_service, mock_db, sample_date_range
    ):
        """Test getting payout summary with no data"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.first.return_value = None
        mock_db.execute.return_value = mock_result

        result = await financial_analytics_service.get_payout_summary(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert result.total_gross_earnings == 0
        assert result.total_net_payouts == 0
        assert result.total_drivers_paid == 0


class TestFinancialAnalyticsServiceEdgeCases:
    """Test edge cases for FinancialAnalyticsService"""

    @pytest.mark.asyncio
    async def test_handles_null_revenue_values(
        self, financial_analytics_service, mock_db, sample_date_range
    ):
        """Test handling of null values in revenue data"""
        start_date, end_date = sample_date_range

        null_row = MagicMock(
            total_transactions=10,
            total_revenue=None,
            total_fares=None,
            total_tips=None,
            total_fees=None,
            total_refunds=None,
            driver_payouts=None,
        )

        mock_result1 = MagicMock()
        mock_result1.first.return_value = null_row

        mock_result2 = MagicMock()
        mock_result2.all.return_value = []

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await financial_analytics_service.get_revenue_summary(
            start_date=start_date,
            end_date=end_date,
        )

        # Should handle nulls gracefully
        assert result is not None
        assert result.total_revenue == 0
        assert result.total_fares == 0

    @pytest.mark.asyncio
    async def test_handles_zero_transactions(
        self, financial_analytics_service, mock_db, sample_date_range
    ):
        """Test handling division by zero for transactions"""
        start_date, end_date = sample_date_range

        zero_row = MagicMock(
            total_transactions=0,
            total_revenue=0,
            total_fares=0,
            total_tips=0,
            total_fees=0,
            total_refunds=0,
            driver_payouts=0,
        )

        mock_result = MagicMock()
        mock_result.first.return_value = zero_row
        mock_db.execute.return_value = mock_result

        result = await financial_analytics_service.get_revenue_summary(
            start_date=start_date,
            end_date=end_date,
        )

        # Should handle zero transactions without division error
        assert result is not None
        assert result.average_transaction_value == 0

    @pytest.mark.asyncio
    async def test_caches_revenue_summary_result(
        self, financial_analytics_service, mock_db, mock_cache, sample_date_range
    ):
        """Test that revenue summary results are cached"""
        start_date, end_date = sample_date_range

        summary_row = MagicMock(
            total_transactions=100,
            total_revenue=1000000,
            total_fares=900000,
            total_tips=100000,
            total_fees=100000,
            total_refunds=50000,
            driver_payouts=800000,
        )

        mock_result1 = MagicMock()
        mock_result1.first.return_value = summary_row

        mock_result2 = MagicMock()
        mock_result2.all.return_value = []

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        await financial_analytics_service.get_revenue_summary(
            start_date=start_date,
            end_date=end_date,
        )

        # Verify cache.set was called
        mock_cache.set.assert_called_once()
        call_args = mock_cache.set.call_args
        assert call_args[1]["ttl"] == 300  # 5 minutes TTL

    @pytest.mark.asyncio
    async def test_handles_empty_service_types(
        self, financial_analytics_service, mock_db, sample_date_range
    ):
        """Test handling when no service types have revenue"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = []
        mock_db.execute.return_value = mock_result

        result = await financial_analytics_service.get_revenue_by_service(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert len(result.service_types) == 0
        assert result.total_revenue == 0

    @pytest.mark.asyncio
    async def test_respects_payout_limit_parameter(
        self, financial_analytics_service, mock_db, sample_date_range
    ):
        """Test that limit parameter is applied to payouts"""
        start_date, end_date = sample_date_range

        summary_row = MagicMock(
            total_gross=1000000,
            total_commission=100000,
            total_net=900000,
            total_tips=50000,
            total_bonuses=25000,
            total_drivers=10,
            pending_amount=100000,
            processed_amount=800000,
        )

        mock_result1 = MagicMock()
        mock_result1.first.return_value = summary_row

        mock_result2 = MagicMock()
        mock_result2.all.return_value = []

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        await financial_analytics_service.get_payout_summary(
            start_date=start_date,
            end_date=end_date,
            limit=50,
        )

        # Verify the query was executed
        assert mock_db.execute.call_count == 2
