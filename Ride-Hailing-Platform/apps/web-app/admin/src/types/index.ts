export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  profilePhoto?: string;
  rating: number;
  totalRides: number;
  status: 'active' | 'suspended' | 'banned';
  createdAt: string;
}

export interface Driver {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  profilePhoto?: string;
  rating: number;
  totalRides: number;
  totalEarnings: number;
  status: 'active' | 'suspended' | 'pending' | 'rejected';
  isOnline: boolean;
  documentsStatus: 'pending' | 'approved' | 'rejected' | 'incomplete';
  vehicle?: {
    make: string;
    model: string;
    year: number;
    color: string;
    licensePlate: string;
    vehicleType: string;
  };
  createdAt: string;
}

export interface Ride {
  id: string;
  status: 'pending' | 'accepted' | 'arriving' | 'arrived' | 'in_progress' | 'completed' | 'cancelled';
  pickup: {
    address: string;
    lat: number;
    lng: number;
  };
  dropoff: {
    address: string;
    lat: number;
    lng: number;
  };
  fare: number;
  distance: number;
  duration: number;
  vehicleType: string;
  paymentMethod: string;
  rider?: User;
  driver?: Driver;
  createdAt: string;
  completedAt?: string;
}

export interface Payment {
  id: string;
  type: 'ride' | 'withdrawal' | 'refund' | 'subscription';
  amount: number;
  status: 'pending' | 'completed' | 'failed' | 'refunded';
  paymentMethod: string;
  userId?: string;
  driverId?: string;
  rideId?: string;
  createdAt: string;
}

export interface Promo {
  id: string;
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderAmount?: number;
  maxDiscount?: number;
  validFrom: string;
  validUntil: string;
  usageLimit?: number;
  usedCount: number;
  isActive: boolean;
  createdAt: string;
}

export interface DashboardStats {
  totalUsers: number;
  totalDrivers: number;
  totalRides: number;
  totalRevenue: number;
  activeRides: number;
  onlineDrivers: number;
  todayRides: number;
  todayRevenue: number;
  userGrowth: number;
  rideGrowth: number;
  revenueGrowth: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
