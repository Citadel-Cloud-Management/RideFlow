import { Response } from 'express';

interface CacheHeaderOptions {
  public?: boolean;
  private?: boolean;
  maxAge?: number;
  sMaxAge?: number;
  staleWhileRevalidate?: number;
  staleIfError?: number;
  noCache?: boolean;
  noStore?: boolean;
  mustRevalidate?: boolean;
  immutable?: boolean;
  varyBy?: string[];
}

export function setCacheHeaders(res: Response, options: CacheHeaderOptions): void {
  const directives: string[] = [];

  if (options.noStore) {
    directives.push('no-store');
  } else if (options.noCache) {
    directives.push('no-cache');
  } else {
    if (options.public) {
      directives.push('public');
    } else if (options.private) {
      directives.push('private');
    }

    if (options.maxAge !== undefined) {
      directives.push(`max-age=${options.maxAge}`);
    }

    if (options.sMaxAge !== undefined) {
      directives.push(`s-maxage=${options.sMaxAge}`);
    }

    if (options.staleWhileRevalidate !== undefined) {
      directives.push(`stale-while-revalidate=${options.staleWhileRevalidate}`);
    }

    if (options.staleIfError !== undefined) {
      directives.push(`stale-if-error=${options.staleIfError}`);
    }

    if (options.mustRevalidate) {
      directives.push('must-revalidate');
    }

    if (options.immutable) {
      directives.push('immutable');
    }
  }

  if (directives.length > 0) {
    res.set('Cache-Control', directives.join(', '));
  }

  if (options.varyBy && options.varyBy.length > 0) {
    res.set('Vary', options.varyBy.join(', '));
  }
}

// Preset cache configurations
export const CachePresets = {
  // Static assets - cache for 1 year
  static: {
    public: true,
    maxAge: 31536000,
    immutable: true,
  },

  // API responses - cache for 1 minute, stale for 5 minutes
  api: {
    public: true,
    maxAge: 60,
    staleWhileRevalidate: 300,
    varyBy: ['Authorization', 'Accept-Encoding'],
  },

  // User-specific data - private cache
  userSpecific: {
    private: true,
    maxAge: 60,
    varyBy: ['Authorization'],
  },

  // No caching
  noCache: {
    noStore: true,
  },

  // Real-time data - no caching
  realtime: {
    noCache: true,
    mustRevalidate: true,
  },
};
