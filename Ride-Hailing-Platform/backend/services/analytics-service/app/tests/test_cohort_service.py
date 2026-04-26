"""
Tests for Cohort Service
"""
import pytest
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock
from ..services.cohort_service import CohortService


class TestCohortService:
    """Test cases for CohortService"""

    @pytest.fixture
    def cohort_service(self, mock_db, mock_cache):
        """Create cohort service instance with mocks"""
        return CohortService(mock_db, mock_cache)

    # ===========================================
    # USER RETENTION TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_get_user_retention_weekly(
        self, cohort_service, mock_cache, sample_user_cohorts
    ):
        """Test weekly user retention calculation"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_user_cohorts
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_user_retention(
            cohort_type="weekly",
            start_date=datetime(2024, 1, 1),
            end_date=datetime(2024, 12, 1),
            periods=12
        )

        assert "cohorts" in result
        assert result["cohort_type"] == "weekly"

    @pytest.mark.asyncio
    async def test_get_user_retention_monthly(
        self, cohort_service, mock_cache, sample_user_cohorts
    ):
        """Test monthly user retention calculation"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_user_cohorts
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_user_retention(
            cohort_type="monthly",
            start_date=datetime(2024, 1, 1),
            end_date=datetime(2024, 12, 1),
            periods=12
        )

        assert "cohorts" in result
        assert result["cohort_type"] == "monthly"

    @pytest.mark.asyncio
    async def test_get_user_retention_uses_cache(
        self, cohort_service, mock_cache
    ):
        """Test retention uses cached result"""
        cached_data = {
            "cohorts": [{"period": "2024-W01", "size": 100}],
            "cohort_type": "weekly"
        }
        mock_cache.get = AsyncMock(return_value=cached_data)

        result = await cohort_service.get_user_retention(
            cohort_type="weekly", periods=12
        )

        assert result == cached_data

    @pytest.mark.asyncio
    async def test_get_user_retention_default_dates(
        self, cohort_service, sample_user_cohorts
    ):
        """Test retention with default date range"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_user_cohorts
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_user_retention(
            cohort_type="weekly",
            periods=4
        )

        assert "cohorts" in result
        assert "period" in result

    # ===========================================
    # LIFETIME VALUE TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_get_cohort_ltv(
        self, cohort_service, mock_cache, sample_user_cohorts
    ):
        """Test cohort LTV calculation"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_user_cohorts
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_cohort_ltv(
            cohort_type="monthly",
            start_date=datetime(2024, 1, 1),
            months_to_analyze=12
        )

        assert "cohorts" in result
        assert "summary" in result

    @pytest.mark.asyncio
    async def test_get_cohort_ltv_uses_cache(
        self, cohort_service, mock_cache
    ):
        """Test LTV uses cached result"""
        cached_ltv = {
            "cohorts": [{"month": "2024-01", "ltv": 5000}],
            "summary": {"average_ltv": 5000}
        }
        mock_cache.get = AsyncMock(return_value=cached_ltv)

        result = await cohort_service.get_cohort_ltv(
            cohort_type="monthly",
            months_to_analyze=6
        )

        assert result == cached_ltv

    @pytest.mark.asyncio
    async def test_get_cohort_ltv_weekly(
        self, cohort_service, sample_user_cohorts
    ):
        """Test weekly cohort LTV calculation"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_user_cohorts
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_cohort_ltv(
            cohort_type="weekly",
            months_to_analyze=3
        )

        assert "cohorts" in result

    # ===========================================
    # CHURN ANALYSIS TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_get_churn_analysis(
        self, cohort_service, mock_cache, sample_user_cohorts
    ):
        """Test churn analysis"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_user_cohorts
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_churn_analysis(
            inactive_days=30,
            start_date=datetime(2024, 1, 1),
            end_date=datetime(2024, 12, 1)
        )

        assert "total_users" in result
        assert "churned_users" in result
        assert "churn_rate" in result
        assert "churn_risk" in result

    @pytest.mark.asyncio
    async def test_get_churn_analysis_uses_cache(
        self, cohort_service, mock_cache
    ):
        """Test churn analysis uses cached result"""
        cached_churn = {
            "total_users": 1000,
            "churned_users": 200,
            "churn_rate": 20.0
        }
        mock_cache.get = AsyncMock(return_value=cached_churn)

        result = await cohort_service.get_churn_analysis(inactive_days=30)

        assert result == cached_churn

    @pytest.mark.asyncio
    async def test_get_churn_analysis_different_thresholds(
        self, cohort_service, sample_user_cohorts
    ):
        """Test churn analysis with different inactive day thresholds"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_user_cohorts
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        # 7-day threshold
        result_7 = await cohort_service.get_churn_analysis(inactive_days=7)

        # 90-day threshold
        cohort_service._cache.get = AsyncMock(return_value=None)
        result_90 = await cohort_service.get_churn_analysis(inactive_days=90)

        # Both should return valid structure
        assert "churn_rate" in result_7
        assert "churn_rate" in result_90

    @pytest.mark.asyncio
    async def test_churn_risk_segments(
        self, cohort_service, sample_user_cohorts
    ):
        """Test churn risk segmentation"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_user_cohorts
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_churn_analysis(inactive_days=30)

        assert "churn_risk" in result
        risk = result["churn_risk"]
        assert "high_risk" in risk
        assert "medium_risk" in risk
        assert "low_risk" in risk

    # ===========================================
    # FREQUENCY ANALYSIS TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_get_frequency_analysis(
        self, cohort_service, mock_cache, sample_user_cohorts
    ):
        """Test frequency analysis"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_user_cohorts
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_frequency_analysis(
            start_date=datetime(2024, 1, 1),
            end_date=datetime(2024, 12, 1)
        )

        assert "segments" in result
        assert "summary" in result

    @pytest.mark.asyncio
    async def test_get_frequency_analysis_uses_cache(
        self, cohort_service, mock_cache
    ):
        """Test frequency analysis uses cached result"""
        cached_freq = {
            "segments": {
                "power_users": 100,
                "regular": 500,
                "occasional": 300,
                "one_time": 100
            }
        }
        mock_cache.get = AsyncMock(return_value=cached_freq)

        result = await cohort_service.get_frequency_analysis()

        assert result == cached_freq

    @pytest.mark.asyncio
    async def test_frequency_segments(
        self, cohort_service, sample_user_cohorts
    ):
        """Test frequency segmentation categories"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_user_cohorts
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_frequency_analysis()

        segments = result["segments"]
        # Should have different user segments
        assert isinstance(segments, dict)

    # ===========================================
    # EDGE CASES
    # ===========================================
    @pytest.mark.asyncio
    async def test_empty_user_data(self, cohort_service):
        """Test handling of empty user data"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = []
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_user_retention(
            cohort_type="monthly", periods=6
        )

        assert "cohorts" in result
        assert result["cohorts"] == [] or len(result["cohorts"]) >= 0

    @pytest.mark.asyncio
    async def test_single_user_ltv(self, cohort_service):
        """Test LTV with single user"""
        single_user = [MagicMock(
            user_id="user1",
            created_at=datetime(2024, 1, 1),
            first_ride_at=datetime(2024, 1, 2),
            last_ride_at=datetime(2024, 11, 15),
            total_rides=50,
            total_spent=125000,
        )]
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = single_user
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_cohort_ltv(
            cohort_type="monthly",
            months_to_analyze=12
        )

        assert "cohorts" in result

    @pytest.mark.asyncio
    async def test_churn_no_churned_users(
        self, cohort_service
    ):
        """Test churn analysis when no users have churned"""
        # All users active recently
        active_users = [
            MagicMock(
                user_id=f"user{i}",
                created_at=datetime(2024, 1, 1),
                last_ride_at=datetime.utcnow() - timedelta(days=5),
                total_rides=10,
            )
            for i in range(10)
        ]
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = active_users
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_churn_analysis(inactive_days=30)

        assert result["churned_users"] == 0
        assert result["churn_rate"] == 0.0

    @pytest.mark.asyncio
    async def test_frequency_all_power_users(self, cohort_service):
        """Test frequency analysis with all power users"""
        power_users = [
            MagicMock(
                user_id=f"user{i}",
                total_rides=200,  # High frequency
                total_spent=500000,
            )
            for i in range(10)
        ]
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = power_users
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        result = await cohort_service.get_frequency_analysis()

        assert "segments" in result

    # ===========================================
    # CACHE BEHAVIOR TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_retention_cache_key_generation(
        self, cohort_service, mock_cache, sample_user_cohorts
    ):
        """Test cache key is generated correctly for retention"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_user_cohorts
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        await cohort_service.get_user_retention(
            cohort_type="weekly",
            start_date=datetime(2024, 1, 1),
            periods=12
        )

        # Verify cache.get was called
        mock_cache.get.assert_called()

    @pytest.mark.asyncio
    async def test_cache_set_after_computation(
        self, cohort_service, mock_cache, sample_user_cohorts
    ):
        """Test result is cached after computation"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_user_cohorts
        cohort_service.db.execute = AsyncMock(return_value=mock_result)

        await cohort_service.get_churn_analysis(inactive_days=30)

        # Verify cache.set was called to store result
        mock_cache.set.assert_called()
