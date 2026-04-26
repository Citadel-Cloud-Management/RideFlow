interface EndpointCacheConfig {
  path: string;
  method: string;
  ttl: number;
  varyBy?: string[];
  condition?: (req: any) => boolean;
}

export const apiCacheConfig: EndpointCacheConfig[] = [
  // Pricing - cache for 5 minutes
  {
    path: '/api/v1/pricing/estimate',
    method: 'GET',
    ttl: 300,
    varyBy: ['Authorization'],
  },

  // Vehicle types - cache for 1 hour
  {
    path: '/api/v1/pricing/vehicle-types',
    method: 'GET',
    ttl: 3600,
  },

  // User profile - cache for 1 minute (user-specific)
  {
    path: '/api/v1/users/:id',
    method: 'GET',
    ttl: 60,
    varyBy: ['Authorization'],
    condition: (req) => req.params.id === req.user?.id,
  },

  // Driver availability - short cache (30 seconds)
  {
    path: '/api/v1/drivers/nearby',
    method: 'GET',
    ttl: 30,
    varyBy: ['Authorization'],
  },

  // Popular locations - cache for 1 hour
  {
    path: '/api/v1/locations/popular',
    method: 'GET',
    ttl: 3600,
  },

  // Promo codes - cache for 5 minutes
  {
    path: '/api/v1/promos/validate',
    method: 'GET',
    ttl: 300,
  },
];
