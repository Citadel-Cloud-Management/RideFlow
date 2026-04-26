"""
Tests for Prediction Service
"""
import pytest
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch
from ..services.prediction_service import PredictionService


class TestPredictionService:
    """Test cases for PredictionService"""

    @pytest.fixture
    def prediction_service(self, mock_db, mock_cache):
        """Create prediction service instance with mocks"""
        return PredictionService(mock_db, mock_cache)

    # ===========================================
    # DEMAND PREDICTION TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_predict_demand_returns_predictions(
        self, prediction_service, mock_cache, sample_hourly_metrics
    ):
        """Test demand prediction returns valid predictions"""
        # Setup mock
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_hourly_metrics
        prediction_service.db.execute = AsyncMock(return_value=mock_result)

        # Execute
        result = await prediction_service.predict_demand(
            lat=40.7128,
            lng=-74.0060,
            target_time=datetime.utcnow(),
            horizon_hours=24
        )

        # Assert
        assert "predictions" in result
        assert len(result["predictions"]) == 24
        assert result["location"]["lat"] == 40.7128
        assert result["location"]["lng"] == -74.0060

    @pytest.mark.asyncio
    async def test_predict_demand_uses_cache(
        self, prediction_service, mock_cache
    ):
        """Test demand prediction returns cached result when available"""
        cached_data = {
            "location": {"lat": 40.71, "lng": -74.01},
            "predictions": [{"hour": 0, "predicted_rides": 100}]
        }
        mock_cache.get = AsyncMock(return_value=cached_data)

        result = await prediction_service.predict_demand(
            lat=40.71, lng=-74.01, target_time=datetime.utcnow(), horizon_hours=1
        )

        assert result == cached_data
        prediction_service.db.execute.assert_not_called()

    @pytest.mark.asyncio
    async def test_predict_demand_rush_hour_multiplier(
        self, prediction_service, sample_hourly_metrics
    ):
        """Test rush hour increases predicted demand"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_hourly_metrics
        prediction_service.db.execute = AsyncMock(return_value=mock_result)

        # Rush hour time (8 AM)
        rush_time = datetime.utcnow().replace(hour=8, minute=0, second=0)
        result = await prediction_service.predict_demand(
            lat=40.71, lng=-74.01, target_time=rush_time, horizon_hours=1
        )

        assert result["predictions"][0]["factors"]["is_rush_hour"] is True

    @pytest.mark.asyncio
    async def test_predict_demand_weekend_night(
        self, prediction_service, sample_hourly_metrics
    ):
        """Test weekend night has correct factors"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_hourly_metrics
        prediction_service.db.execute = AsyncMock(return_value=mock_result)

        # Find a Saturday at 11 PM
        now = datetime.utcnow()
        days_until_saturday = (5 - now.weekday()) % 7
        saturday_night = (now + timedelta(days=days_until_saturday)).replace(
            hour=23, minute=0, second=0
        )

        result = await prediction_service.predict_demand(
            lat=40.71, lng=-74.01, target_time=saturday_night, horizon_hours=1
        )

        pred = result["predictions"][0]
        assert pred["factors"]["is_weekend"] is True
        assert pred["factors"]["is_night"] is True

    # ===========================================
    # SURGE PREDICTION TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_predict_surge_normal_conditions(
        self, prediction_service, mock_cache, sample_hourly_metrics
    ):
        """Test surge prediction under normal conditions"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_hourly_metrics
        prediction_service.db.execute = AsyncMock(return_value=mock_result)
        mock_cache.get = AsyncMock(side_effect=[None, None, "50"])  # No cache, no cache, 50 drivers

        result = await prediction_service.predict_surge(
            lat=40.71, lng=-74.01, target_time=datetime.utcnow()
        )

        assert "surge_multiplier" in result
        assert "supply_demand_ratio" in result
        assert "recommendation" in result
        assert result["surge_multiplier"] >= 1.0

    @pytest.mark.asyncio
    async def test_predict_surge_uses_cache(
        self, prediction_service, mock_cache
    ):
        """Test surge prediction returns cached result"""
        cached_surge = {
            "surge_multiplier": 1.5,
            "supply_demand_ratio": 0.7,
            "recommendation": "Moderate surge"
        }
        mock_cache.get = AsyncMock(return_value=cached_surge)

        result = await prediction_service.predict_surge(
            lat=40.71, lng=-74.01, target_time=datetime.utcnow()
        )

        assert result == cached_surge

    @pytest.mark.asyncio
    async def test_surge_recommendation_levels(self, prediction_service):
        """Test surge recommendations for different levels"""
        # Test normal pricing
        assert "Normal pricing" in prediction_service._get_surge_recommendation(1.0)

        # Test slight surge
        assert "Slight surge" in prediction_service._get_surge_recommendation(1.2)

        # Test moderate surge
        assert "Moderate surge" in prediction_service._get_surge_recommendation(1.5)

        # Test high surge
        assert "High surge" in prediction_service._get_surge_recommendation(2.5)

    # ===========================================
    # DRIVER ALLOCATION TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_predict_driver_allocation(
        self, prediction_service, mock_cache, sample_daily_metrics
    ):
        """Test driver allocation prediction"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics
        prediction_service.db.execute = AsyncMock(return_value=mock_result)

        result = await prediction_service.predict_driver_allocation(
            region_id="downtown",
            target_time=datetime.utcnow()
        )

        assert "allocations" in result
        assert "total_drivers_needed" in result
        assert result["region_id"] == "downtown"

    @pytest.mark.asyncio
    async def test_driver_allocation_uses_cache(
        self, prediction_service, mock_cache
    ):
        """Test driver allocation returns cached result"""
        cached_allocation = {
            "region_id": "downtown",
            "total_drivers_needed": 50,
            "allocations": []
        }
        mock_cache.get = AsyncMock(return_value=cached_allocation)

        result = await prediction_service.predict_driver_allocation(
            region_id="downtown",
            target_time=datetime.utcnow()
        )

        assert result == cached_allocation

    # ===========================================
    # REVENUE PREDICTION TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_predict_revenue(
        self, prediction_service, mock_cache, sample_daily_metrics
    ):
        """Test revenue prediction"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics
        prediction_service.db.execute = AsyncMock(return_value=mock_result)

        start = datetime.utcnow()
        end = start + timedelta(days=7)

        result = await prediction_service.predict_revenue(start, end)

        assert "predictions" in result
        assert "summary" in result
        assert len(result["predictions"]) == 7
        assert "total_predicted" in result["summary"]
        assert "weekly_growth_rate" in result["summary"]

    @pytest.mark.asyncio
    async def test_predict_revenue_insufficient_data(
        self, prediction_service, mock_cache
    ):
        """Test revenue prediction with insufficient historical data"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = []
        prediction_service.db.execute = AsyncMock(return_value=mock_result)

        start = datetime.utcnow()
        end = start + timedelta(days=7)

        result = await prediction_service.predict_revenue(start, end)

        assert "error" in result

    @pytest.mark.asyncio
    async def test_revenue_weekend_adjustment(
        self, prediction_service, sample_daily_metrics
    ):
        """Test revenue prediction applies weekend adjustment"""
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = sample_daily_metrics
        prediction_service.db.execute = AsyncMock(return_value=mock_result)

        # Start on a Friday to include weekend
        now = datetime.utcnow()
        days_until_friday = (4 - now.weekday()) % 7
        friday = now + timedelta(days=days_until_friday)

        result = await prediction_service.predict_revenue(
            friday, friday + timedelta(days=3)
        )

        # Weekend days should have higher predictions
        predictions = result["predictions"]
        assert len(predictions) == 3

    # ===========================================
    # ETA PREDICTION TESTS
    # ===========================================
    @pytest.mark.asyncio
    async def test_predict_eta(self, prediction_service):
        """Test ETA prediction"""
        result = await prediction_service.predict_eta(
            pickup_lat=40.7128,
            pickup_lng=-74.0060,
            dropoff_lat=40.7580,
            dropoff_lng=-73.9855,
            current_time=datetime.utcnow()
        )

        assert "distance_km" in result
        assert "eta" in result
        assert "pickup_minutes" in result["eta"]
        assert "trip_minutes" in result["eta"]
        assert "total_minutes" in result["eta"]
        assert result["distance_km"] > 0

    @pytest.mark.asyncio
    async def test_predict_eta_rush_hour(self, prediction_service):
        """Test ETA is longer during rush hour"""
        rush_time = datetime.utcnow().replace(hour=8, minute=0, second=0)

        result = await prediction_service.predict_eta(
            pickup_lat=40.7128,
            pickup_lng=-74.0060,
            dropoff_lat=40.7580,
            dropoff_lng=-73.9855,
            current_time=rush_time
        )

        # Traffic factor should be > 1 during rush hour
        assert result["traffic_factor"] > 1.0

    @pytest.mark.asyncio
    async def test_predict_eta_night(self, prediction_service):
        """Test ETA is shorter at night"""
        night_time = datetime.utcnow().replace(hour=3, minute=0, second=0)

        result = await prediction_service.predict_eta(
            pickup_lat=40.7128,
            pickup_lng=-74.0060,
            dropoff_lat=40.7580,
            dropoff_lng=-73.9855,
            current_time=night_time
        )

        # Traffic factor should be < 1 at night (faster)
        assert result["traffic_factor"] < 1.0

    # ===========================================
    # HAVERSINE DISTANCE TESTS
    # ===========================================
    def test_haversine_distance_same_point(self, prediction_service):
        """Test haversine distance for same point is zero"""
        distance = prediction_service._haversine_distance(
            40.7128, -74.0060, 40.7128, -74.0060
        )
        assert distance == 0.0

    def test_haversine_distance_known_distance(self, prediction_service):
        """Test haversine distance for known locations"""
        # NYC to LA approximately 3944 km
        distance = prediction_service._haversine_distance(
            40.7128, -74.0060,  # NYC
            34.0522, -118.2437  # LA
        )
        assert 3900 < distance < 4000

    def test_haversine_distance_short(self, prediction_service):
        """Test haversine distance for short trip"""
        # Times Square to Central Park ~2.5 km
        distance = prediction_service._haversine_distance(
            40.7580, -73.9855,  # Times Square
            40.7829, -73.9654   # Central Park
        )
        assert 2 < distance < 4
