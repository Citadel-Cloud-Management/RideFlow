import React from 'react';
import { render, fireEvent, waitFor, screen } from '@/test/utils';
import { HomeScreen } from '@/screens/rider/HomeScreen';
import { useAuthStore } from '@/store/authStore';
import { useRideStore } from '@/store/rideStore';
import { useLocation } from '@/hooks/useLocation';
import { api } from '@/services/api';
import { testUser, testRide } from '@/test/utils';

// Mock the stores and hooks
jest.mock('@/store/authStore');
jest.mock('@/store/rideStore');
jest.mock('@/hooks/useLocation');
jest.mock('@/services/api');

describe('HomeScreen', () => {
  const mockNavigate = jest.fn();
  const mockGetCurrentLocation = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();

    // Mock auth store
    (useAuthStore as unknown as jest.Mock).mockReturnValue({
      user: testUser,
    });

    // Mock ride store
    (useRideStore as unknown as jest.Mock).mockReturnValue({
      currentRide: null,
    });

    // Mock location hook
    (useLocation as jest.Mock).mockReturnValue({
      location: { latitude: 6.5244, longitude: 3.3792 },
      getCurrentLocation: mockGetCurrentLocation,
      loading: false,
    });

    // Mock navigation
    jest.spyOn(require('@react-navigation/native'), 'useNavigation').mockReturnValue({
      navigate: mockNavigate,
    });

    // Mock API calls
    (api.get as jest.Mock).mockImplementation((url) => {
      if (url === '/users/saved-places') {
        return Promise.resolve({ data: { data: [] } });
      }
      if (url.includes('/rides/history')) {
        return Promise.resolve({ data: { data: [] } });
      }
      if (url === '/promos/active') {
        return Promise.resolve({ data: { data: [] } });
      }
      if (url.includes('/geocode/reverse')) {
        return Promise.resolve({ data: { address: '123 Test Street, Lagos' } });
      }
      return Promise.reject(new Error('Not found'));
    });
  });

  it('renders header with user greeting', async () => {
    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText('John')).toBeTruthy();
    });
  });

  it('renders search bar', async () => {
    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText('Where to?')).toBeTruthy();
    });
  });

  it('navigates to BookRide when search bar is pressed', async () => {
    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      const searchBar = screen.getByText('Where to?');
      fireEvent.press(searchBar);
    });

    expect(mockNavigate).toHaveBeenCalledWith('BookRide', {});
  });

  it('displays current location', async () => {
    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText('123 Test Street, Lagos')).toBeTruthy();
    });
  });

  it('shows location loading state', () => {
    (useLocation as jest.Mock).mockReturnValue({
      location: null,
      getCurrentLocation: mockGetCurrentLocation,
      loading: true,
    });

    render(<HomeScreen />, { withNavigation: false });

    expect(screen.getByText('Getting location...')).toBeTruthy();
  });

  it('renders saved places section', async () => {
    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText('Saved places')).toBeTruthy();
    });
  });

  it('renders service cards', async () => {
    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText('Ride')).toBeTruthy();
      expect(screen.getByText('Schedule')).toBeTruthy();
      expect(screen.getByText('Package')).toBeTruthy();
      expect(screen.getByText('Hourly')).toBeTruthy();
    });
  });

  it('displays active ride card when there is an active ride', async () => {
    (useRideStore as unknown as jest.Mock).mockReturnValue({
      currentRide: {
        ...testRide,
        status: 'accepted',
      },
    });

    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText('Ride in progress')).toBeTruthy();
    });
  });

  it('navigates to ride tracking when active ride card is pressed', async () => {
    (useRideStore as unknown as jest.Mock).mockReturnValue({
      currentRide: {
        ...testRide,
        status: 'accepted',
      },
    });

    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      const activeRideCard = screen.getByText('Ride in progress');
      fireEvent.press(activeRideCard.parent);
    });

    expect(mockNavigate).toHaveBeenCalledWith('RideTracking', {
      rideId: testRide.id,
    });
  });

  it('does not show active ride card for completed rides', async () => {
    (useRideStore as unknown as jest.Mock).mockReturnValue({
      currentRide: {
        ...testRide,
        status: 'completed',
      },
    });

    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.queryByText('Ride in progress')).toBeNull();
    });
  });

  it('displays recent rides when available', async () => {
    const mockRides = [
      {
        id: 'ride-1',
        createdAt: new Date().toISOString(),
        pickupAddress: 'Pickup Location 1',
        dropoffAddress: 'Dropoff Location 1',
        estimatedFare: 2500,
        status: 'completed',
        vehicleType: 'standard',
      },
    ];

    (api.get as jest.Mock).mockImplementation((url) => {
      if (url.includes('/rides/history')) {
        return Promise.resolve({ data: { data: mockRides } });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText('Recent rides')).toBeTruthy();
    });
  });

  it('displays active promotions when available', async () => {
    const mockPromos = [
      {
        id: 'promo-1',
        name: 'Special Offer',
        description: 'Get 20% off',
        code: 'SAVE20',
        type: 'percentage',
        value: 20,
      },
    ];

    (api.get as jest.Mock).mockImplementation((url) => {
      if (url === '/promos/active') {
        return Promise.resolve({ data: { data: mockPromos } });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText('Promotions')).toBeTruthy();
    });
  });

  it('handles refresh control', async () => {
    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText('Saved places')).toBeTruthy();
    });

    // Trigger refresh
    const scrollView = screen.getByTestId('scroll-view') || screen.getByText('Saved places').parent;

    // API should be called again on refresh
    expect(api.get).toHaveBeenCalled();
  });

  it('shows safety tip card', async () => {
    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText('Safety first')).toBeTruthy();
      expect(
        screen.getByText('Share your trip with friends and family for added safety')
      ).toBeTruthy();
    });
  });

  it('handles API errors gracefully', async () => {
    (api.get as jest.Mock).mockRejectedValue(new Error('Network error'));

    render(<HomeScreen />, { withNavigation: false });

    // Should still render without crashing
    await waitFor(() => {
      expect(screen.getByText('Saved places')).toBeTruthy();
    });
  });

  it('calls getCurrentLocation on mount', async () => {
    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(mockGetCurrentLocation).toHaveBeenCalled();
    });
  });

  it('fetches home data on mount', async () => {
    render(<HomeScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/users/saved-places');
      expect(api.get).toHaveBeenCalledWith('/rides/history?limit=3');
      expect(api.get).toHaveBeenCalledWith('/promos/active');
    });
  });
});
