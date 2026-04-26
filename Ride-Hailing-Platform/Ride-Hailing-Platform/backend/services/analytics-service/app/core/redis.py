import redis.asyncio as redis
from typing import Optional, Any
import json
from .config import settings

# Redis client
redis_client: Optional[redis.Redis] = None


async def get_redis() -> redis.Redis:
    """Get Redis client instance"""
    global redis_client
    if redis_client is None:
        redis_client = redis.from_url(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
        )
    return redis_client


async def close_redis():
    """Close Redis connection"""
    global redis_client
    if redis_client:
        await redis_client.close()
        redis_client = None


class CacheService:
    """Cache service for analytics data"""

    def __init__(self, client: redis.Redis):
        self.client = client
        self.default_ttl = settings.CACHE_TTL

    async def get(self, key: str) -> Optional[Any]:
        """Get value from cache"""
        data = await self.client.get(key)
        if data:
            return json.loads(data)
        return None

    async def set(self, key: str, value: Any, ttl: Optional[int] = None) -> bool:
        """Set value in cache"""
        ttl = ttl or self.default_ttl
        return await self.client.setex(key, ttl, json.dumps(value, default=str))

    async def delete(self, key: str) -> bool:
        """Delete key from cache"""
        return await self.client.delete(key) > 0

    async def exists(self, key: str) -> bool:
        """Check if key exists"""
        return await self.client.exists(key) > 0

    def make_key(self, prefix: str, *args) -> str:
        """Create cache key"""
        return f"analytics:{prefix}:{':'.join(str(a) for a in args)}"
