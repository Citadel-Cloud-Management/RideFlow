import api from './api';

// =============================================================================
// Types
// =============================================================================

export interface DashboardStats {
  totalUsers: number;
  totalDrivers: number;
  totalRides: number;
  totalRevenue: number;
  activeRides: number;
  onlineDrivers: number;
  todayRides: number;
  todayRevenue: number;
  weeklyRevenue: number[];
  weeklyRides: number[];
  ridesByStatus: {
    completed: number;
    cancelled: number;
    inProgress: number;
  };
}

export interface User {
  id: string;
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  status: 'active' | 'suspended' | 'banned';
  rating: number;
  totalRides: number;
  walletBalance: number;
  createdAt: string;
  lastActiveAt?: string;
}

export interface Driver {
  id: string;
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  status: 'active' | 'suspended' | 'pending' | 'rejected';
  isOnline: boolean;
  rating: number;
  totalRides: number;
  totalEarnings: number;
  verificationStatus: 'pending' | 'approved' | 'rejected';
  documentsStatus: {
    license: 'pending' | 'approved' | 'rejected' | 'missing';
    insurance: 'pending' | 'approved' | 'rejected' | 'missing';
    registration: 'pending' | 'approved' | 'rejected' | 'missing';
    background: 'pending' | 'approved' | 'rejected' | 'missing';
  };
  vehicle: {
    make: string;
    model: string;
    year: number;
    color: string;
    licensePlate: string;
    type: string;
  };
  createdAt: string;
}

export interface Ride {
  id: string;
  riderId: string;
  driverId?: string;
  riderName: string;
  driverName?: string;
  status: string;
  pickupAddress: string;
  dropoffAddress: string;
  fare: number;
  distance: number;
  duration: number;
  vehicleType: string;
  paymentMethod: string;
  paymentStatus: string;
  rating?: number;
  createdAt: string;
  completedAt?: string;
}

export interface Payment {
  id: string;
  rideId?: string;
  userId: string;
  userName: string;
  type: string;
  amount: number;
  currency: string;
  status: string;
  paymentMethod: string;
  provider: string;
  createdAt: string;
}

export interface PromoCode {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minFare?: number;
  maxDiscount?: number;
  usageLimit?: number;
  usedCount: number;
  isActive: boolean;
  startDate: string;
  endDate: string;
  createdAt: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface QueryParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  startDate?: string;
  endDate?: string;
}

// =============================================================================
// Admin Service
// =============================================================================

class AdminService {
  // =========================================================================
  // Dashboard
  // =========================================================================

  /**
   * Get dashboard statistics
   */
  async getDashboardStats(): Promise<DashboardStats> {
    const response = await api.get('/admin/dashboard/stats');
    return response.data;
  }

  /**
   * Get recent activity for dashboard
   */
  async getRecentActivity(limit = 10): Promise<Array<{
    id: string;
    type: string;
    message: string;
    timestamp: string;
  }>> {
    const response = await api.get('/admin/dashboard/activity', { params: { limit } });
    return response.data.activities || response.data || [];
  }

  // =========================================================================
  // Users Management
  // =========================================================================

  /**
   * Get paginated users list
   */
  async getUsers(params?: QueryParams): Promise<PaginatedResponse<User>> {
    const response = await api.get('/admin/users', { params });
    return response.data;
  }

  /**
   * Get user by ID
   */
  async getUser(userId: string): Promise<User> {
    const response = await api.get(`/admin/users/${userId}`);
    return response.data.user || response.data;
  }

  /**
   * Update user status
   */
  async updateUserStatus(userId: string, status: 'active' | 'suspended' | 'banned'): Promise<void> {
    await api.patch(`/admin/users/${userId}/status`, { status });
  }

  /**
   * Get user's ride history
   */
  async getUserRides(userId: string, params?: QueryParams): Promise<PaginatedResponse<Ride>> {
    const response = await api.get(`/admin/users/${userId}/rides`, { params });
    return response.data;
  }

  /**
   * Get user's transactions
   */
  async getUserTransactions(userId: string, params?: QueryParams): Promise<PaginatedResponse<Payment>> {
    const response = await api.get(`/admin/users/${userId}/transactions`, { params });
    return response.data;
  }

  // =========================================================================
  // Drivers Management
  // =========================================================================

  /**
   * Get paginated drivers list
   */
  async getDrivers(params?: QueryParams): Promise<PaginatedResponse<Driver>> {
    const response = await api.get('/admin/drivers', { params });
    return response.data;
  }

  /**
   * Get driver by ID
   */
  async getDriver(driverId: string): Promise<Driver> {
    const response = await api.get(`/admin/drivers/${driverId}`);
    return response.data.driver || response.data;
  }

  /**
   * Update driver status
   */
  async updateDriverStatus(driverId: string, status: 'active' | 'suspended'): Promise<void> {
    await api.patch(`/admin/drivers/${driverId}/status`, { status });
  }

  /**
   * Approve driver verification
   */
  async approveDriver(driverId: string): Promise<void> {
    await api.post(`/admin/drivers/${driverId}/approve`);
  }

  /**
   * Reject driver verification
   */
  async rejectDriver(driverId: string, reason: string): Promise<void> {
    await api.post(`/admin/drivers/${driverId}/reject`, { reason });
  }

  /**
   * Update driver document status
   */
  async updateDocumentStatus(
    driverId: string,
    documentType: 'license' | 'insurance' | 'registration' | 'background',
    status: 'approved' | 'rejected',
    reason?: string
  ): Promise<void> {
    await api.patch(`/admin/drivers/${driverId}/documents/${documentType}`, { status, reason });
  }

  /**
   * Get driver's earnings
   */
  async getDriverEarnings(driverId: string, params?: { startDate?: string; endDate?: string }): Promise<{
    total: number;
    rides: number;
    tips: number;
    bonuses: number;
    deductions: number;
  }> {
    const response = await api.get(`/admin/drivers/${driverId}/earnings`, { params });
    return response.data;
  }

  // =========================================================================
  // Rides Management
  // =========================================================================

  /**
   * Get paginated rides list
   */
  async getRides(params?: QueryParams): Promise<PaginatedResponse<Ride>> {
    const response = await api.get('/admin/rides', { params });
    return response.data;
  }

  /**
   * Get ride by ID
   */
  async getRide(rideId: string): Promise<Ride & {
    rider: User;
    driver?: Driver;
    route?: any;
    timeline: Array<{ event: string; timestamp: string }>;
  }> {
    const response = await api.get(`/admin/rides/${rideId}`);
    return response.data.ride || response.data;
  }

  /**
   * Cancel a ride (admin override)
   */
  async cancelRide(rideId: string, reason: string): Promise<void> {
    await api.post(`/admin/rides/${rideId}/cancel`, { reason });
  }

  /**
   * Issue refund for a ride
   */
  async refundRide(rideId: string, amount: number, reason: string): Promise<void> {
    await api.post(`/admin/rides/${rideId}/refund`, { amount, reason });
  }

  // =========================================================================
  // Payments Management
  // =========================================================================

  /**
   * Get paginated payments list
   */
  async getPayments(params?: QueryParams): Promise<PaginatedResponse<Payment>> {
    const response = await api.get('/admin/payments', { params });
    return response.data;
  }

  /**
   * Get payment by ID
   */
  async getPayment(paymentId: string): Promise<Payment> {
    const response = await api.get(`/admin/payments/${paymentId}`);
    return response.data.payment || response.data;
  }

  /**
   * Process refund
   */
  async processRefund(paymentId: string, amount: number, reason: string): Promise<void> {
    await api.post(`/admin/payments/${paymentId}/refund`, { amount, reason });
  }

  /**
   * Get payment summary
   */
  async getPaymentSummary(params?: { startDate?: string; endDate?: string }): Promise<{
    totalRevenue: number;
    totalRefunds: number;
    netRevenue: number;
    transactionCount: number;
    averageTransactionValue: number;
    byPaymentMethod: Record<string, number>;
  }> {
    const response = await api.get('/admin/payments/summary', { params });
    return response.data;
  }

  // =========================================================================
  // Promo Codes Management
  // =========================================================================

  /**
   * Get paginated promo codes list
   */
  async getPromoCodes(params?: QueryParams): Promise<PaginatedResponse<PromoCode>> {
    const response = await api.get('/admin/promos', { params });
    return response.data;
  }

  /**
   * Get promo code by ID
   */
  async getPromoCode(promoId: string): Promise<PromoCode> {
    const response = await api.get(`/admin/promos/${promoId}`);
    return response.data.promo || response.data;
  }

  /**
   * Create a new promo code
   */
  async createPromoCode(promo: Omit<PromoCode, 'id' | 'usedCount' | 'createdAt'>): Promise<PromoCode> {
    const response = await api.post('/admin/promos', promo);
    return response.data.promo || response.data;
  }

  /**
   * Update a promo code
   */
  async updatePromoCode(promoId: string, updates: Partial<PromoCode>): Promise<PromoCode> {
    const response = await api.put(`/admin/promos/${promoId}`, updates);
    return response.data.promo || response.data;
  }

  /**
   * Delete a promo code
   */
  async deletePromoCode(promoId: string): Promise<void> {
    await api.delete(`/admin/promos/${promoId}`);
  }

  /**
   * Toggle promo code active status
   */
  async togglePromoCode(promoId: string, isActive: boolean): Promise<void> {
    await api.patch(`/admin/promos/${promoId}/toggle`, { isActive });
  }

  // =========================================================================
  // Reports
  // =========================================================================

  /**
   * Generate rides report
   */
  async generateRidesReport(params: {
    startDate: string;
    endDate: string;
    format: 'json' | 'csv' | 'pdf';
  }): Promise<Blob | any> {
    const response = await api.get('/admin/reports/rides', {
      params,
      responseType: params.format !== 'json' ? 'blob' : 'json',
    });
    return response.data;
  }

  /**
   * Generate revenue report
   */
  async generateRevenueReport(params: {
    startDate: string;
    endDate: string;
    groupBy: 'day' | 'week' | 'month';
  }): Promise<{
    summary: {
      totalRevenue: number;
      totalRides: number;
      avgFare: number;
    };
    data: Array<{
      period: string;
      revenue: number;
      rides: number;
    }>;
  }> {
    const response = await api.get('/admin/reports/revenue', { params });
    return response.data;
  }

  /**
   * Generate drivers report
   */
  async generateDriversReport(params: {
    startDate: string;
    endDate: string;
  }): Promise<{
    summary: {
      totalDrivers: number;
      activeDrivers: number;
      newDrivers: number;
      avgRating: number;
    };
    topDrivers: Array<{
      id: string;
      name: string;
      rides: number;
      earnings: number;
      rating: number;
    }>;
  }> {
    const response = await api.get('/admin/reports/drivers', { params });
    return response.data;
  }

  // =========================================================================
  // Settings
  // =========================================================================

  /**
   * Get platform settings
   */
  async getSettings(): Promise<Record<string, any>> {
    const response = await api.get('/admin/settings');
    return response.data.settings || response.data;
  }

  /**
   * Update platform settings
   */
  async updateSettings(settings: Record<string, any>): Promise<void> {
    await api.put('/admin/settings', settings);
  }

  /**
   * Get pricing configuration
   */
  async getPricingConfig(): Promise<{
    baseFare: Record<string, number>;
    perKm: Record<string, number>;
    perMin: Record<string, number>;
    minimumFare: Record<string, number>;
    surgeMultipliers: Record<string, number>;
    platformFeePercent: number;
  }> {
    const response = await api.get('/admin/settings/pricing');
    return response.data;
  }

  /**
   * Update pricing configuration
   */
  async updatePricingConfig(config: any): Promise<void> {
    await api.put('/admin/settings/pricing', config);
  }
}

export const adminService = new AdminService();
export default adminService;
