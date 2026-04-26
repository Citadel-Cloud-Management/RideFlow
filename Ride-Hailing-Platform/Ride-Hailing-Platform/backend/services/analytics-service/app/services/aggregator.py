"""
Event Aggregator Service
Consumes events from Kafka and updates metrics tables
"""
from datetime import datetime, timedelta
from typing import Dict, Any, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
import asyncio
import json
from aiokafka import AIOKafkaConsumer
from ..models.analytics import DailyMetrics, HourlyMetrics, AnalyticsEvent
from ..core.config import settings
from ..core.redis import CacheService
import logging

logger = logging.getLogger(__name__)


class EventAggregator:
    """Aggregates events from Kafka into metrics tables"""

    def __init__(self, db: AsyncSession, cache: CacheService):
        self.db = db
        self.cache = cache
        self.consumer: Optional[AIOKafkaConsumer] = None
        self._running = False

    async def start(self):
        """Start consuming events from Kafka"""
        self.consumer = AIOKafkaConsumer(
            'ride.completed',
            'ride.cancelled',
            'ride.requested',
            'payment.completed',
            'user.registered',
            'driver.registered',
            'driver.online',
            'driver.offline',
            bootstrap_servers=settings.KAFKA_BROKERS,
            group_id='analytics-aggregator',
            value_deserializer=lambda m: json.loads(m.decode('utf-8')),
            auto_offset_reset='latest',
        )
        await self.consumer.start()
        self._running = True
        logger.info("Event aggregator started")

        try:
            async for msg in self.consumer:
                if not self._running:
                    break
                await self._process_event(msg.topic, msg.value)
        finally:
            await self.consumer.stop()

    async def stop(self):
        """Stop the aggregator"""
        self._running = False
        if self.consumer:
            await self.consumer.stop()

    async def _process_event(self, topic: str, event: Dict[str, Any]):
        """Process an event and update metrics"""
        try:
            timestamp = datetime.fromisoformat(event.get('timestamp', datetime.utcnow().isoformat()))

            if topic == 'ride.completed':
                await self._handle_ride_completed(event, timestamp)
            elif topic == 'ride.cancelled':
                await self._handle_ride_cancelled(event, timestamp)
            elif topic == 'ride.requested':
                await self._handle_ride_requested(event, timestamp)
            elif topic == 'payment.completed':
                await self._handle_payment_completed(event, timestamp)
            elif topic == 'user.registered':
                await self._handle_user_registered(event, timestamp)
            elif topic == 'driver.registered':
                await self._handle_driver_registered(event, timestamp)
            elif topic in ('driver.online', 'driver.offline'):
                await self._handle_driver_status(event, timestamp, topic == 'driver.online')

            # Track raw event
            await self._track_raw_event(topic, event, timestamp)
            await self.db.commit()

        except Exception as e:
            logger.error(f"Error processing event {topic}: {e}")
            await self.db.rollback()

    # ===========================================
    # EVENT HANDLERS
    # ===========================================

    async def _handle_ride_completed(self, event: Dict[str, Any], timestamp: datetime):
        """Handle ride completed event"""
        data = event.get('data', event)

        daily = await self._get_or_create_daily_metrics(timestamp)
        hourly = await self._get_or_create_hourly_metrics(timestamp)

        # Update daily metrics
        daily.total_rides += 1
        daily.completed_rides += 1
        daily.total_ride_distance += data.get('actualDistance', 0) / 1000  # Convert to km

        # Update average duration (running average)
        duration = data.get('actualDuration', 0)
        if daily.completed_rides > 1:
            daily.average_ride_duration = (
                (daily.average_ride_duration * (daily.completed_rides - 1) + duration)
                / daily.completed_rides
            )
        else:
            daily.average_ride_duration = duration

        # Update average distance
        distance = data.get('actualDistance', 0) / 1000
        if daily.completed_rides > 1:
            daily.average_ride_distance = (
                (daily.average_ride_distance * (daily.completed_rides - 1) + distance)
                / daily.completed_rides
            )
        else:
            daily.average_ride_distance = distance

        # Update vehicle type breakdown
        vehicle_type = data.get('vehicleType', 'economy')
        if not daily.by_vehicle_type:
            daily.by_vehicle_type = {}
        daily.by_vehicle_type[vehicle_type] = daily.by_vehicle_type.get(vehicle_type, 0) + 1

        # Update city breakdown
        city = data.get('city', 'unknown')
        if not daily.by_city:
            daily.by_city = {}
        if city not in daily.by_city:
            daily.by_city[city] = {'rides': 0, 'revenue': 0}
        daily.by_city[city]['rides'] += 1

        # Update hourly metrics
        hourly.completed_rides += 1
        hourly.revenue += data.get('actualFare', 0)

        # Update wait time metrics
        wait_time = data.get('waitTime', 0)
        if hourly.completed_rides > 1:
            hourly.average_wait_time = (
                (hourly.average_wait_time * (hourly.completed_rides - 1) + wait_time)
                / hourly.completed_rides
            )
        else:
            hourly.average_wait_time = wait_time

        # Invalidate cache
        await self._invalidate_cache(timestamp)

    async def _handle_ride_cancelled(self, event: Dict[str, Any], timestamp: datetime):
        """Handle ride cancelled event"""
        daily = await self._get_or_create_daily_metrics(timestamp)
        hourly = await self._get_or_create_hourly_metrics(timestamp)

        daily.total_rides += 1
        daily.cancelled_rides += 1
        hourly.cancelled_rides += 1

        await self._invalidate_cache(timestamp)

    async def _handle_ride_requested(self, event: Dict[str, Any], timestamp: datetime):
        """Handle ride requested event"""
        hourly = await self._get_or_create_hourly_metrics(timestamp)
        hourly.ride_requests += 1
        hourly.active_riders += 1

    async def _handle_payment_completed(self, event: Dict[str, Any], timestamp: datetime):
        """Handle payment completed event"""
        data = event.get('data', event)
        daily = await self._get_or_create_daily_metrics(timestamp)

        amount = data.get('amount', 0)
        payment_type = data.get('type', 'fare')

        daily.total_revenue += amount

        if payment_type == 'fare':
            daily.total_fares += amount
        elif payment_type == 'tip':
            daily.total_tips += amount
        elif payment_type == 'refund':
            daily.total_refunds += amount
            daily.total_revenue -= amount * 2  # Deduct refund

        # Update city revenue
        city = data.get('city', 'unknown')
        if daily.by_city and city in daily.by_city:
            daily.by_city[city]['revenue'] += amount

        await self._invalidate_cache(timestamp)

    async def _handle_user_registered(self, event: Dict[str, Any], timestamp: datetime):
        """Handle new user registration"""
        daily = await self._get_or_create_daily_metrics(timestamp)
        daily.new_users += 1
        await self._invalidate_cache(timestamp)

    async def _handle_driver_registered(self, event: Dict[str, Any], timestamp: datetime):
        """Handle new driver registration"""
        daily = await self._get_or_create_daily_metrics(timestamp)
        daily.new_drivers += 1
        await self._invalidate_cache(timestamp)

    async def _handle_driver_status(self, event: Dict[str, Any], timestamp: datetime, is_online: bool):
        """Handle driver online/offline status"""
        hourly = await self._get_or_create_hourly_metrics(timestamp)

        if is_online:
            hourly.active_drivers += 1
        else:
            hourly.active_drivers = max(0, hourly.active_drivers - 1)

        # Update daily active drivers (max for the day)
        daily = await self._get_or_create_daily_metrics(timestamp)
        daily.active_drivers = max(daily.active_drivers, hourly.active_drivers)

    # ===========================================
    # HELPER METHODS
    # ===========================================

    async def _get_or_create_daily_metrics(self, timestamp: datetime) -> DailyMetrics:
        """Get or create daily metrics record for a given date"""
        date = timestamp.replace(hour=0, minute=0, second=0, microsecond=0)

        query = select(DailyMetrics).where(
            DailyMetrics.date == date,
            DailyMetrics.metric_type == 'aggregate'
        )
        result = await self.db.execute(query)
        metrics = result.scalar_one_or_none()

        if not metrics:
            metrics = DailyMetrics(
                date=date,
                metric_type='aggregate',
                by_city={},
                by_vehicle_type={},
            )
            self.db.add(metrics)
            await self.db.flush()

        return metrics

    async def _get_or_create_hourly_metrics(self, timestamp: datetime) -> HourlyMetrics:
        """Get or create hourly metrics record for a given hour"""
        hour = timestamp.replace(minute=0, second=0, microsecond=0)

        query = select(HourlyMetrics).where(
            HourlyMetrics.hour == hour,
            HourlyMetrics.metric_type == 'aggregate'
        )
        result = await self.db.execute(query)
        metrics = result.scalar_one_or_none()

        if not metrics:
            metrics = HourlyMetrics(
                hour=hour,
                metric_type='aggregate',
            )
            self.db.add(metrics)
            await self.db.flush()

        return metrics

    async def _track_raw_event(self, topic: str, event: Dict[str, Any], timestamp: datetime):
        """Track raw analytics event"""
        data = event.get('data', event)

        raw_event = AnalyticsEvent(
            event_type=topic.replace('.', '_'),
            event_source=topic.split('.')[0],
            user_id=data.get('userId') or data.get('riderId'),
            driver_id=data.get('driverId'),
            ride_id=data.get('rideId'),
            properties=data,
            timestamp=timestamp,
        )
        self.db.add(raw_event)

    async def _invalidate_cache(self, timestamp: datetime):
        """Invalidate relevant cache entries"""
        date_str = timestamp.strftime('%Y-%m-%d')
        await self.cache.delete_pattern(f"dashboard:*")
        await self.cache.delete_pattern(f"rides:*")
        await self.cache.delete_pattern(f"revenue:*")
        await self.cache.delete_pattern(f"realtime:*")


class MetricsRollup:
    """Roll up hourly metrics to daily metrics"""

    def __init__(self, db: AsyncSession):
        self.db = db

    async def rollup_daily_metrics(self, date: datetime):
        """Aggregate hourly metrics into daily metrics"""
        start_of_day = date.replace(hour=0, minute=0, second=0, microsecond=0)
        end_of_day = start_of_day + timedelta(days=1)

        # Get all hourly metrics for the day
        query = select(HourlyMetrics).where(
            HourlyMetrics.hour >= start_of_day,
            HourlyMetrics.hour < end_of_day,
        )
        result = await self.db.execute(query)
        hourly_metrics = result.scalars().all()

        if not hourly_metrics:
            return

        # Get or create daily metrics
        daily_query = select(DailyMetrics).where(
            DailyMetrics.date == start_of_day,
            DailyMetrics.metric_type == 'aggregate'
        )
        daily_result = await self.db.execute(daily_query)
        daily = daily_result.scalar_one_or_none()

        if not daily:
            daily = DailyMetrics(date=start_of_day, metric_type='aggregate')
            self.db.add(daily)

        # Aggregate hourly into daily
        daily.total_rides = sum(h.ride_requests for h in hourly_metrics)
        daily.completed_rides = sum(h.completed_rides for h in hourly_metrics)
        daily.cancelled_rides = sum(h.cancelled_rides for h in hourly_metrics)
        daily.total_revenue = sum(h.revenue for h in hourly_metrics)
        daily.active_users = max((h.active_riders for h in hourly_metrics), default=0)
        daily.active_drivers = max((h.active_drivers for h in hourly_metrics), default=0)

        # Calculate averages
        completed_hours = [h for h in hourly_metrics if h.completed_rides > 0]
        if completed_hours:
            daily.average_wait_time = sum(h.average_wait_time for h in completed_hours) / len(completed_hours)
            daily.average_fare = daily.total_revenue / daily.completed_rides if daily.completed_rides > 0 else 0

        await self.db.commit()
        logger.info(f"Rolled up daily metrics for {date.strftime('%Y-%m-%d')}")


class DemandPredictor:
    """Predict demand for surge pricing"""

    def __init__(self, cache: CacheService):
        self.cache = cache

    async def predict_demand(self, location: Dict[str, float], timestamp: datetime) -> float:
        """
        Predict demand ratio for a location and time
        Returns a value between 0 and 1 (demand/supply ratio)
        """
        # Get historical patterns for this hour and day of week
        hour = timestamp.hour
        day_of_week = timestamp.weekday()
        area_key = f"{round(location['lat'], 2)}:{round(location['lng'], 2)}"

        # Check cached prediction
        cache_key = f"demand_prediction:{area_key}:{day_of_week}:{hour}"
        cached = await self.cache.get(cache_key)
        if cached:
            return float(cached)

        # Get current supply/demand from cache
        active_drivers = await self.cache.get(f"active_drivers:{area_key}") or 0
        active_requests = await self.cache.get(f"active_requests:{area_key}") or 0

        if active_drivers == 0:
            return 1.0  # Max demand when no drivers

        demand_ratio = min(float(active_requests) / max(float(active_drivers), 1), 1.0)

        # Apply time-based adjustments
        # Rush hours (7-9 AM, 5-8 PM) have higher base demand
        if hour in [7, 8, 9] or hour in [17, 18, 19, 20]:
            demand_ratio = min(demand_ratio * 1.3, 1.0)

        # Weekend nights have higher demand
        if day_of_week in [4, 5] and hour in [21, 22, 23, 0, 1, 2]:
            demand_ratio = min(demand_ratio * 1.4, 1.0)

        # Cache the prediction
        await self.cache.set(cache_key, str(demand_ratio), ttl=300)

        return demand_ratio

    async def update_supply_demand(
        self,
        location: Dict[str, float],
        active_drivers: int,
        active_requests: int
    ):
        """Update current supply/demand counts for an area"""
        area_key = f"{round(location['lat'], 2)}:{round(location['lng'], 2)}"

        await self.cache.set(f"active_drivers:{area_key}", str(active_drivers), ttl=60)
        await self.cache.set(f"active_requests:{area_key}", str(active_requests), ttl=60)
