/**
 * MongoDB Models for RideFlow Platform
 * Handles geospatial data, real-time locations, and flexible schemas
 */

import mongoose, { Schema, Document, Model } from 'mongoose';

// ===================
// DRIVER LOCATION MODEL
// ===================

export interface IDriverLocation extends Document {
  driverId: string;
  location: {
    type: 'Point';
    coordinates: [number, number]; // [longitude, latitude]
  };
  heading: number;
  speed: number;
  accuracy: number;
  vehicleType: string;
  status: 'available' | 'busy' | 'offline';
  lastUpdated: Date;
  metadata: {
    batteryLevel?: number;
    appVersion?: string;
    deviceModel?: string;
    networkType?: string;
  };
}

const DriverLocationSchema = new Schema<IDriverLocation>(
  {
    driverId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        required: true,
        default: 'Point',
      },
      coordinates: {
        type: [Number],
        required: true,
        validate: {
          validator: function (coords: number[]) {
            return (
              coords.length === 2 &&
              coords[0] >= -180 &&
              coords[0] <= 180 &&
              coords[1] >= -90 &&
              coords[1] <= 90
            );
          },
          message: 'Invalid coordinates',
        },
      },
    },
    heading: {
      type: Number,
      min: 0,
      max: 360,
      default: 0,
    },
    speed: {
      type: Number,
      min: 0,
      default: 0,
    },
    accuracy: {
      type: Number,
      min: 0,
      default: 0,
    },
    vehicleType: {
      type: String,
      enum: ['economy', 'comfort', 'premium', 'xl', 'wav'],
      required: true,
    },
    status: {
      type: String,
      enum: ['available', 'busy', 'offline'],
      default: 'offline',
      index: true,
    },
    lastUpdated: {
      type: Date,
      default: Date.now,
      index: true,
    },
    metadata: {
      batteryLevel: Number,
      appVersion: String,
      deviceModel: String,
      networkType: String,
    },
  },
  {
    timestamps: true,
    collection: 'driver_locations',
  }
);

// Geospatial index for location queries
DriverLocationSchema.index({ location: '2dsphere' });
// Compound index for filtered queries
DriverLocationSchema.index({ status: 1, vehicleType: 1 });
// TTL index - documents expire after 5 minutes of no updates
DriverLocationSchema.index({ lastUpdated: 1 }, { expireAfterSeconds: 300 });

export const DriverLocation: Model<IDriverLocation> = mongoose.model<IDriverLocation>(
  'DriverLocation',
  DriverLocationSchema
);

// ===================
// TRIP ROUTE MODEL
// ===================

export interface ITripRoute extends Document {
  tripId: string;
  route: {
    type: 'LineString';
    coordinates: [number, number][]; // Array of [longitude, latitude]
  };
  waypoints: Array<{
    location: {
      type: 'Point';
      coordinates: [number, number];
    };
    timestamp: Date;
    event: 'pickup' | 'dropoff' | 'stop' | 'location_update';
    accuracy?: number;
    speed?: number;
  }>;
  totalDistance: number;
  totalDuration: number;
  polyline?: string; // Encoded polyline for efficient storage
  trafficConditions?: Array<{
    segmentIndex: number;
    condition: 'light' | 'moderate' | 'heavy';
    delay: number;
  }>;
  createdAt: Date;
}

const TripRouteSchema = new Schema<ITripRoute>(
  {
    tripId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    route: {
      type: {
        type: String,
        enum: ['LineString'],
        required: true,
        default: 'LineString',
      },
      coordinates: {
        type: [[Number]],
        required: true,
      },
    },
    waypoints: [
      {
        location: {
          type: {
            type: String,
            enum: ['Point'],
            default: 'Point',
          },
          coordinates: [Number],
        },
        timestamp: { type: Date, required: true },
        event: {
          type: String,
          enum: ['pickup', 'dropoff', 'stop', 'location_update'],
          required: true,
        },
        accuracy: Number,
        speed: Number,
      },
    ],
    totalDistance: {
      type: Number,
      min: 0,
    },
    totalDuration: {
      type: Number,
      min: 0,
    },
    polyline: String,
    trafficConditions: [
      {
        segmentIndex: Number,
        condition: {
          type: String,
          enum: ['light', 'moderate', 'heavy'],
        },
        delay: Number,
      },
    ],
  },
  {
    timestamps: true,
    collection: 'trip_routes',
  }
);

// Geospatial index for route queries
TripRouteSchema.index({ route: '2dsphere' });

export const TripRoute: Model<ITripRoute> = mongoose.model<ITripRoute>('TripRoute', TripRouteSchema);

// ===================
// LOCATION HISTORY MODEL
// ===================

export interface ILocationHistory extends Document {
  entityId: string;
  entityType: 'driver' | 'rider';
  date: string; // YYYY-MM-DD format for easy partitioning
  locations: Array<{
    coordinates: [number, number];
    timestamp: Date;
    heading?: number;
    speed?: number;
    accuracy?: number;
  }>;
  summary: {
    totalDistance: number;
    activeTime: number;
    startLocation?: [number, number];
    endLocation?: [number, number];
  };
}

const LocationHistorySchema = new Schema<ILocationHistory>(
  {
    entityId: {
      type: String,
      required: true,
      index: true,
    },
    entityType: {
      type: String,
      enum: ['driver', 'rider'],
      required: true,
    },
    date: {
      type: String,
      required: true,
      index: true,
    },
    locations: [
      {
        coordinates: {
          type: [Number],
          required: true,
        },
        timestamp: { type: Date, required: true },
        heading: Number,
        speed: Number,
        accuracy: Number,
      },
    ],
    summary: {
      totalDistance: { type: Number, default: 0 },
      activeTime: { type: Number, default: 0 },
      startLocation: [Number],
      endLocation: [Number],
    },
  },
  {
    timestamps: true,
    collection: 'location_history',
  }
);

// Compound index for entity + date queries
LocationHistorySchema.index({ entityId: 1, date: -1 });
// TTL index - expire after 90 days
LocationHistorySchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const LocationHistory: Model<ILocationHistory> = mongoose.model<ILocationHistory>(
  'LocationHistory',
  LocationHistorySchema
);

// ===================
// GEOFENCE MODEL
// ===================

export interface IGeofence extends Document {
  name: string;
  type: 'service_area' | 'surge_zone' | 'airport' | 'restricted' | 'pickup_zone';
  boundary: {
    type: 'Polygon';
    coordinates: [number, number][][];
  };
  properties: {
    surgeMultiplier?: number;
    pickupInstructions?: string;
    restrictions?: string[];
    operatingHours?: {
      start: string;
      end: string;
      timezone: string;
    };
  };
  isActive: boolean;
  priority: number;
  createdAt: Date;
  updatedAt: Date;
}

const GeofenceSchema = new Schema<IGeofence>(
  {
    name: {
      type: String,
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['service_area', 'surge_zone', 'airport', 'restricted', 'pickup_zone'],
      required: true,
      index: true,
    },
    boundary: {
      type: {
        type: String,
        enum: ['Polygon'],
        required: true,
        default: 'Polygon',
      },
      coordinates: {
        type: [[[Number]]],
        required: true,
      },
    },
    properties: {
      surgeMultiplier: { type: Number, min: 1.0, max: 5.0 },
      pickupInstructions: String,
      restrictions: [String],
      operatingHours: {
        start: String,
        end: String,
        timezone: String,
      },
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    priority: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    collection: 'geofences',
  }
);

// Geospatial index for boundary queries
GeofenceSchema.index({ boundary: '2dsphere' });

export const Geofence: Model<IGeofence> = mongoose.model<IGeofence>('Geofence', GeofenceSchema);

// ===================
// DEMAND HEATMAP MODEL
// ===================

export interface IDemandHeatmap extends Document {
  timestamp: Date;
  hour: number;
  dayOfWeek: number;
  cells: Array<{
    h3Index: string; // H3 hexagonal grid index
    center: {
      type: 'Point';
      coordinates: [number, number];
    };
    demand: number;
    supply: number;
    surgeMultiplier: number;
    avgWaitTime: number;
  }>;
  metadata: {
    resolution: number;
    totalDemand: number;
    totalSupply: number;
    avgSurge: number;
  };
}

const DemandHeatmapSchema = new Schema<IDemandHeatmap>(
  {
    timestamp: {
      type: Date,
      required: true,
      index: true,
    },
    hour: {
      type: Number,
      min: 0,
      max: 23,
      required: true,
    },
    dayOfWeek: {
      type: Number,
      min: 0,
      max: 6,
      required: true,
    },
    cells: [
      {
        h3Index: { type: String, required: true },
        center: {
          type: {
            type: String,
            enum: ['Point'],
            default: 'Point',
          },
          coordinates: [Number],
        },
        demand: { type: Number, default: 0 },
        supply: { type: Number, default: 0 },
        surgeMultiplier: { type: Number, default: 1.0 },
        avgWaitTime: { type: Number, default: 0 },
      },
    ],
    metadata: {
      resolution: { type: Number, default: 7 }, // H3 resolution
      totalDemand: Number,
      totalSupply: Number,
      avgSurge: Number,
    },
  },
  {
    timestamps: true,
    collection: 'demand_heatmaps',
  }
);

// TTL index - expire after 7 days
DemandHeatmapSchema.index({ timestamp: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });
// Compound index for time-based queries
DemandHeatmapSchema.index({ hour: 1, dayOfWeek: 1 });

export const DemandHeatmap: Model<IDemandHeatmap> = mongoose.model<IDemandHeatmap>(
  'DemandHeatmap',
  DemandHeatmapSchema
);

// ===================
// USER PREFERENCES MODEL
// ===================

export interface IUserPreferences extends Document {
  userId: string;
  notifications: {
    push: boolean;
    email: boolean;
    sms: boolean;
    marketing: boolean;
    rideUpdates: boolean;
    promotions: boolean;
  };
  ride: {
    preferredVehicleType: string;
    preferredPaymentMethod?: string;
    quietRide: boolean;
    musicPreference?: string;
    temperature?: 'cool' | 'normal' | 'warm';
    accessibilityNeeds?: string[];
  };
  privacy: {
    shareLocation: boolean;
    shareRideStatus: boolean;
    allowDataAnalytics: boolean;
  };
  app: {
    language: string;
    theme: 'light' | 'dark' | 'system';
    mapStyle: string;
  };
}

const UserPreferencesSchema = new Schema<IUserPreferences>(
  {
    userId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    notifications: {
      push: { type: Boolean, default: true },
      email: { type: Boolean, default: true },
      sms: { type: Boolean, default: true },
      marketing: { type: Boolean, default: false },
      rideUpdates: { type: Boolean, default: true },
      promotions: { type: Boolean, default: true },
    },
    ride: {
      preferredVehicleType: { type: String, default: 'economy' },
      preferredPaymentMethod: String,
      quietRide: { type: Boolean, default: false },
      musicPreference: String,
      temperature: {
        type: String,
        enum: ['cool', 'normal', 'warm'],
      },
      accessibilityNeeds: [String],
    },
    privacy: {
      shareLocation: { type: Boolean, default: true },
      shareRideStatus: { type: Boolean, default: true },
      allowDataAnalytics: { type: Boolean, default: true },
    },
    app: {
      language: { type: String, default: 'en' },
      theme: {
        type: String,
        enum: ['light', 'dark', 'system'],
        default: 'system',
      },
      mapStyle: { type: String, default: 'default' },
    },
  },
  {
    timestamps: true,
    collection: 'user_preferences',
  }
);

export const UserPreferences: Model<IUserPreferences> = mongoose.model<IUserPreferences>(
  'UserPreferences',
  UserPreferencesSchema
);

// ===================
// EXPORT ALL MODELS
// ===================

export default {
  DriverLocation,
  TripRoute,
  LocationHistory,
  Geofence,
  DemandHeatmap,
  UserPreferences,
};
