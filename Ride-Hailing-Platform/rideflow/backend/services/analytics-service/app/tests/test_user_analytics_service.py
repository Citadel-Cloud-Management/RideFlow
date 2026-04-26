"""
Tests for User Analytics Service
"""
import pytest
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.user_analytics_service import UserAnalyticsService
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
def user_analytics_service(mock_db, mock_cache):
    """Create user analytics service instance"""
    return UserAnalyticsService(db=mock_db, cache=mock_cache)


@pytest.fixture
def sample_date_range():
    """Sample date range for tests"""
    end_date = datetime.utcnow()
    start_date = end_date - timedelta(days=30)
    return start_date, end_date


@pytest.fixture
def sample_growth_rows():
    """Sample user growth query results"""
    base_date = datetime.utcnow() - timedelta(days=7)
    return [
        MagicMock(
            period=base_date + timedelta(days=i),
            new_users=50 + i * 5,
        )
        for i in range(7)
    ]


@pytest.fixture
def sample_cohort_rows():
    """Sample cohort query results"""
    base_date = datetime(2024, 1, 1)
    return [
        MagicMock(
            cohort_period=base_date + timedelta(days=i * 30),
            cohort_size=100 + i * 10,
        )
        for i in range(6)
    ]


@pytest.fixture
def sample_activity_rows():
    """Sample user activity query results"""
    return [
        MagicMock(
            user_id=f"user-{i}",
            ride_count=i * 3,
            total_spent=i * 5000,
        )
        for i in range(1, 51)
    ]


class TestUserAnalyticsService:
    """Test cases for UserAnalyticsService"""

    @pytest.mark.asyncio
    async def test_get_user_growth_with_data(
        self, user_analytics_service, mock_db, sample_date_range, sample_growth_rows
    ):
        """Test getting user growth with valid data"""
        start_date, end_date = sample_date_range

        # Mock new users query
        mock_result1 = MagicMock()
        mock_result1.all.return_value = sample_growth_rows

        # Mock total users at start query
        mock_result2 = MagicMock()
        mock_result2.scalar.return_value = 1000

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await user_analytics_service.get_user_growth(
            start_date=start_date,
            end_date=end_date,
            period_type="day",
        )

        assert result is not None
        assert result.period.start == start_date
        assert result.period.end == end_date
        assert len(result.data_points) == 7

    @pytest.mark.asyncio
    async def test_get_user_growth_uses_cache(
        self, user_analytics_service, mock_cache, sample_date_range
    ):
        """Test that cached results are returned when available"""
        start_date, end_date = sample_date_range

        cached_data = {
            "period": {"start": start_date.isoformat(), "end": end_date.isoformat()},
            "data_points": [],
            "summary": {
                "total_users": 1000,
                "new_users_in_period": 0,
                "average_growth_rate": 0,
                "projected_next_month": 1000,
            },
        }
        mock_cache.get.return_value = cached_data

        result = await user_analytics_service.get_user_growth(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        mock_cache.get.assert_called_once()

    @pytest.mark.asyncio
    async def test_get_user_growth_calculates_growth_rate(
        self, user_analytics_service, mock_db, sample_date_range
    ):
        """Test that growth rate is calculated correctly"""
        start_date, end_date = sample_date_range

        growth_rows = [
            MagicMock(period=start_date, new_users=100),
            MagicMock(period=start_date + timedelta(days=1), new_users=110),
        ]

        mock_result1 = MagicMock()
        mock_result1.all.return_value = growth_rows

        mock_result2 = MagicMock()
        mock_result2.scalar.return_value = 1000  # Starting total

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await user_analytics_service.get_user_growth(
            start_date=start_date,
            end_date=end_date,
        )

        assert len(result.data_points) == 2
        # First data point: (1100 - 1000) / 1000 * 100 = 10%
        assert result.data_points[0].growth_rate == 10.0

    @pytest.mark.asyncio
    async def test_get_user_growth_different_period_types(
        self, user_analytics_service, mock_db, sample_date_range
    ):
        """Test user growth with different period types"""
        start_date, end_date = sample_date_range

        for period_type in ["day", "week", "month"]:
            mock_result1 = MagicMock()
            mock_result1.all.return_value = []

            mock_result2 = MagicMock()
            mock_result2.scalar.return_value = 0

            mock_db.execute.side_effect = [mock_result1, mock_result2]

            result = await user_analytics_service.get_user_growth(
                start_date=start_date,
                end_date=end_date,
                period_type=period_type,
            )

            assert result is not None
            mock_db.execute.reset_mock()

    @pytest.mark.asyncio
    async def test_get_user_retention_with_data(
        self, user_analytics_service, mock_db, sample_date_range, sample_cohort_rows
    ):
        """Test getting user retention with valid data"""
        start_date, end_date = sample_date_range

        # Mock cohort query
        mock_result1 = MagicMock()
        mock_result1.all.return_value = sample_cohort_rows[:3]

        # Mock user IDs in cohort
        mock_result2 = MagicMock()
        mock_result2.all.return_value = [("user-1",), ("user-2",), ("user-3",)]

        # Mock active users count
        mock_result3 = MagicMock()
        mock_result3.scalar.return_value = 50

        # Set up execute to handle multiple calls per cohort
        mock_db.execute.side_effect = [
            mock_result1,  # cohort query
            mock_result2, mock_result3, mock_result3, mock_result3, mock_result3, mock_result3, mock_result3,  # cohort 1
            mock_result2, mock_result3, mock_result3, mock_result3, mock_result3, mock_result3, mock_result3,  # cohort 2
            mock_result2, mock_result3, mock_result3, mock_result3, mock_result3, mock_result3, mock_result3,  # cohort 3
        ]

        result = await user_analytics_service.get_user_retention(
            start_date=start_date,
            end_date=end_date,
            cohort_period="month",
            retention_periods=6,
        )

        assert result is not None
        assert len(result.cohorts) <= 3
        assert "overall_retention" in result.__dict__

    @pytest.mark.asyncio
    async def test_get_user_retention_empty_cohorts(
        self, user_analytics_service, mock_db, sample_date_range
    ):
        """Test getting user retention with no cohorts"""
        start_date, end_date = sample_date_range

        mock_result = MagicMock()
        mock_result.all.return_value = []
        mock_db.execute.return_value = mock_result

        result = await user_analytics_service.get_user_retention(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert len(result.cohorts) == 0

    @pytest.mark.asyncio
    async def test_get_user_activity_with_data(
        self, user_analytics_service, mock_db, sample_date_range, sample_activity_rows
    ):
        """Test getting user activity segmentation"""
        start_date, end_date = sample_date_range

        # Total users query
        mock_result1 = MagicMock()
        mock_result1.scalar.return_value = 1000

        # Active users query
        mock_result2 = MagicMock()
        mock_result2.scalar.return_value = 500

        # User rides query
        mock_result3 = MagicMock()
        mock_result3.all.return_value = sample_activity_rows

        # Daily active users query
        mock_result4 = MagicMock()
        mock_result4.all.return_value = [
            MagicMock(date=start_date + timedelta(days=i), active_users=100 + i * 5)
            for i in range(7)
        ]

        mock_db.execute.side_effect = [mock_result1, mock_result2, mock_result3, mock_result4]

        result = await user_analytics_service.get_user_activity(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert result.total_users == 1000
        assert result.active_users == 500
        assert result.active_rate == 50.0
        assert len(result.segments) == 4  # highly_active, moderate, low, inactive

    @pytest.mark.asyncio
    async def test_get_user_activity_segments_correctly(
        self, user_analytics_service, mock_db, sample_date_range
    ):
        """Test that users are segmented correctly by activity level"""
        start_date, end_date = sample_date_range

        activity_rows = [
            MagicMock(user_id="user-1", ride_count=15, total_spent=50000),  # highly_active
            MagicMock(user_id="user-2", ride_count=5, total_spent=20000),   # moderate
            MagicMock(user_id="user-3", ride_count=1, total_spent=5000),    # low
        ]

        mock_result1 = MagicMock()
        mock_result1.scalar.return_value = 100

        mock_result2 = MagicMock()
        mock_result2.scalar.return_value = 3

        mock_result3 = MagicMock()
        mock_result3.all.return_value = activity_rows

        mock_result4 = MagicMock()
        mock_result4.all.return_value = []

        mock_db.execute.side_effect = [mock_result1, mock_result2, mock_result3, mock_result4]

        result = await user_analytics_service.get_user_activity(
            start_date=start_date,
            end_date=end_date,
        )

        # Find segments by name
        segments_by_name = {s.segment_name: s for s in result.segments}

        assert segments_by_name["highly_active"].user_count == 1
        assert segments_by_name["moderate"].user_count == 1
        assert segments_by_name["low"].user_count == 1
        assert segments_by_name["inactive"].user_count == 97  # 100 - 3 active

    @pytest.mark.asyncio
    async def test_get_user_activity_calculates_inactive(
        self, user_analytics_service, mock_db, sample_date_range
    ):
        """Test that inactive users are calculated correctly"""
        start_date, end_date = sample_date_range

        mock_result1 = MagicMock()
        mock_result1.scalar.return_value = 1000

        mock_result2 = MagicMock()
        mock_result2.scalar.return_value = 200

        mock_result3 = MagicMock()
        mock_result3.all.return_value = []

        mock_result4 = MagicMock()
        mock_result4.all.return_value = []

        mock_db.execute.side_effect = [mock_result1, mock_result2, mock_result3, mock_result4]

        result = await user_analytics_service.get_user_activity(
            start_date=start_date,
            end_date=end_date,
        )

        inactive_segment = next(s for s in result.segments if s.segment_name == "inactive")
        assert inactive_segment.user_count == 800  # 1000 - 200


class TestUserAnalyticsServiceEdgeCases:
    """Test edge cases for UserAnalyticsService"""

    @pytest.mark.asyncio
    async def test_handles_zero_users(
        self, user_analytics_service, mock_db, sample_date_range
    ):
        """Test handling when there are no users"""
        start_date, end_date = sample_date_range

        mock_result1 = MagicMock()
        mock_result1.scalar.return_value = 0

        mock_result2 = MagicMock()
        mock_result2.scalar.return_value = 0

        mock_result3 = MagicMock()
        mock_result3.all.return_value = []

        mock_result4 = MagicMock()
        mock_result4.all.return_value = []

        mock_db.execute.side_effect = [mock_result1, mock_result2, mock_result3, mock_result4]

        result = await user_analytics_service.get_user_activity(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert result.total_users == 0
        assert result.active_rate == 0

    @pytest.mark.asyncio
    async def test_handles_zero_previous_total(
        self, user_analytics_service, mock_db, sample_date_range
    ):
        """Test handling growth rate when previous total is zero"""
        start_date, end_date = sample_date_range

        growth_rows = [MagicMock(period=start_date, new_users=100)]

        mock_result1 = MagicMock()
        mock_result1.all.return_value = growth_rows

        mock_result2 = MagicMock()
        mock_result2.scalar.return_value = 0  # Zero starting total

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await user_analytics_service.get_user_growth(
            start_date=start_date,
            end_date=end_date,
        )

        # Should handle zero division gracefully
        assert result is not None
        assert result.data_points[0].growth_rate == 0

    @pytest.mark.asyncio
    async def test_caches_user_growth_result(
        self, user_analytics_service, mock_db, mock_cache, sample_date_range
    ):
        """Test that user growth results are cached"""
        start_date, end_date = sample_date_range

        mock_result1 = MagicMock()
        mock_result1.all.return_value = []

        mock_result2 = MagicMock()
        mock_result2.scalar.return_value = 0

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        await user_analytics_service.get_user_growth(
            start_date=start_date,
            end_date=end_date,
        )

        # Verify cache.set was called with TTL
        mock_cache.set.assert_called_once()
        call_args = mock_cache.set.call_args
        assert call_args[1]["ttl"] == 600  # 10 minutes TTL

    @pytest.mark.asyncio
    async def test_handles_empty_growth_data(
        self, user_analytics_service, mock_db, sample_date_range
    ):
        """Test handling empty growth data"""
        start_date, end_date = sample_date_range

        mock_result1 = MagicMock()
        mock_result1.all.return_value = []

        mock_result2 = MagicMock()
        mock_result2.scalar.return_value = 500

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await user_analytics_service.get_user_growth(
            start_date=start_date,
            end_date=end_date,
        )

        assert result is not None
        assert len(result.data_points) == 0
        assert result.summary["new_users_in_period"] == 0
        assert result.summary["average_growth_rate"] == 0

    @pytest.mark.asyncio
    async def test_calculates_projected_growth(
        self, user_analytics_service, mock_db, sample_date_range
    ):
        """Test projected growth calculation"""
        start_date, end_date = sample_date_range

        growth_rows = [
            MagicMock(period=start_date + timedelta(days=i), new_users=100)
            for i in range(10)
        ]

        mock_result1 = MagicMock()
        mock_result1.all.return_value = growth_rows

        mock_result2 = MagicMock()
        mock_result2.scalar.return_value = 1000

        mock_db.execute.side_effect = [mock_result1, mock_result2]

        result = await user_analytics_service.get_user_growth(
            start_date=start_date,
            end_date=end_date,
        )

        assert "projected_next_month" in result.summary
        # Projection should be based on average growth rate
        assert result.summary["projected_next_month"] >= result.summary["total_users"]
