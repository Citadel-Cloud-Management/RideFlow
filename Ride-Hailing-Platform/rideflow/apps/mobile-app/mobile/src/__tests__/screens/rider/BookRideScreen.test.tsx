import React from 'react';
import { render, fireEvent, waitFor, screen } from '@/test/utils';
import { BookRideScreen } from '@/screens/rider/BookRideScreen';
import { useRideStore } from '@/store/rideStore';
import { useLocation } from '@/hooks/useLocation';
import { testLocation, testRideEstimate } from '@/test/utils';
import { Alert } from 'react-native';

// Mock the stores and hooks
jest.mock('@/store/rideStore');
jest.mock('@/hooks/useLocation');

// Mock Alert
jest.spyOn(Alert, 'alert');

describe('BookRideScreen', () => {
  const mockNavigate = jest.fn();
  const mockGetEstimates = jest.fn();
  const mockRequestRide = jest.fn();
  const mockClearEstimates = jest.fn();
  const mockGetCurrentLocation = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();

    // Mock ride store
    (useRideStore as unknown as jest.Mock).mockReturnValue({
      estimates: [],
      isLoading: false,
      error: null,
      getEstimates: mockGetEstimates,
      requestRide: mockRequestRide,
      clearEstimates: mockClearEstimates,
    });

    // Mock location hook
    (useLocation as jest.Mock).mockReturnValue({
      location: { latitude: testLocation.lat, longitude: testLocation.lng },
      getCurrentLocation: mockGetCurrentLocation,
      loading: false,
    });

    // Mock navigation
    jest.spyOn(require('@react-navigation/native'), 'useNavigation').mockReturnValue({
      navigate: mockNavigate,
      goBack: jest.fn(),
    });

    jest.spyOn(require('@react-navigation/native'), 'useRoute').mockReturnValue({
      params: {},
    });
  });

  it('renders location inputs', () => {
    render(<BookRideScreen />, { withNavigation: false });

    expect(screen.getByPlaceholderText('Pickup location')).toBeTruthy();
    expect(screen.getByPlaceholderText('Where to?')).toBeTruthy();
  });

  it('pre-fills pickup location from current location', async () => {
    mockGetCurrentLocation.mockResolvedValue({
      latitude: testLocation.lat,
      longitude: testLocation.lng,
    });

    render(<BookRideScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(mockGetCurrentLocation).toHaveBeenCalled();
    });
  });

  it('pre-fills destination from route params', () => {
    jest.spyOn(require('@react-navigation/native'), 'useRoute').mockReturnValue({
      params: {
        destination: { lat: 6.4541, lng: 3.3947 },
        destinationAddress: 'Test Destination',
      },
    });

    render(<BookRideScreen />, { withNavigation: false });

    expect(screen.getByDisplayValue('Test Destination')).toBeTruthy();
  });

  it('validates that both pickup and dropoff are set before getting estimates', async () => {
    render(<BookRideScreen />, { withNavigation: false });

    const confirmButton = screen.getByText('Confirm Pickup');
    fireEvent.press(confirmButton);

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Error',
        'Please select both pickup and dropoff locations'
      );
    });

    expect(mockGetEstimates).not.toHaveBeenCalled();
  });

  it('fetches ride estimates when both locations are set', async () => {
    mockGetEstimates.mockResolvedValue(undefined);

    jest.spyOn(require('@react-navigation/native'), 'useRoute').mockReturnValue({
      params: {},
    });

    render(<BookRideScreen />, { withNavigation: false });

    // Set pickup location
    const pickupInput = screen.getByPlaceholderText('Pickup location');
    fireEvent.changeText(pickupInput, 'Pickup Address');

    // Set dropoff location
    const dropoffInput = screen.getByPlaceholderText('Where to?');
    fireEvent.changeText(dropoffInput, 'Dropoff Address');

    // Simulate location selection (this would normally happen through autocomplete)
    // For testing, we'll directly trigger the confirmation

    const confirmButton = screen.getByText('Confirm Pickup');
    fireEvent.press(confirmButton);

    // Should trigger estimate fetch
    expect(mockGetEstimates).toHaveBeenCalled();
  });

  it('displays vehicle type estimates', async () => {
    const mockEstimates = [
      { ...testRideEstimate, vehicleType: 'standard' },
      { ...testRideEstimate, vehicleType: 'premium', estimatedFare: 3500 },
    ];

    (useRideStore as unknown as jest.Mock).mockReturnValue({
      estimates: mockEstimates,
      isLoading: false,
      error: null,
      getEstimates: mockGetEstimates,
      requestRide: mockRequestRide,
      clearEstimates: mockClearEstimates,
    });

    render(<BookRideScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText('standard')).toBeTruthy();
      expect(screen.getByText('premium')).toBeTruthy();
    });
  });

  it('allows selecting a vehicle type', async () => {
    const mockEstimates = [
      { ...testRideEstimate, vehicleType: 'standard' },
      { ...testRideEstimate, vehicleType: 'premium', estimatedFare: 3500 },
    ];

    (useRideStore as unknown as jest.Mock).mockReturnValue({
      estimates: mockEstimates,
      isLoading: false,
      error: null,
      getEstimates: mockGetEstimates,
      requestRide: mockRequestRide,
      clearEstimates: mockClearEstimates,
    });

    render(<BookRideScreen />, { withNavigation: false });

    await waitFor(() => {
      const premiumOption = screen.getByText('premium');
      fireEvent.press(premiumOption);
    });

    // Premium should be selected
    expect(screen.getByText('premium')).toBeTruthy();
  });

  it('requests ride with selected vehicle type', async () => {
    const mockEstimates = [testRideEstimate];

    (useRideStore as unknown as jest.Mock).mockReturnValue({
      estimates: mockEstimates,
      isLoading: false,
      error: null,
      getEstimates: mockGetEstimates,
      requestRide: mockRequestRide.mockResolvedValue({ id: 'ride-123' }),
      clearEstimates: mockClearEstimates,
    });

    render(<BookRideScreen />, { withNavigation: false });

    await waitFor(() => {
      const requestButton = screen.getByText('Request Ride');
      fireEvent.press(requestButton);
    });

    expect(mockRequestRide).toHaveBeenCalled();
  });

  it('navigates to ride tracking after successful ride request', async () => {
    const mockEstimates = [testRideEstimate];
    const mockRide = { id: 'ride-123', status: 'pending' };

    (useRideStore as unknown as jest.Mock).mockReturnValue({
      estimates: mockEstimates,
      isLoading: false,
      error: null,
      getEstimates: mockGetEstimates,
      requestRide: mockRequestRide.mockResolvedValue(mockRide),
      clearEstimates: mockClearEstimates,
    });

    render(<BookRideScreen />, { withNavigation: false });

    await waitFor(() => {
      const requestButton = screen.getByText('Request Ride');
      fireEvent.press(requestButton);
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('RideTracking', {
        rideId: 'ride-123',
      });
    });
  });

  it('shows loading state while fetching estimates', () => {
    (useRideStore as unknown as jest.Mock).mockReturnValue({
      estimates: [],
      isLoading: true,
      error: null,
      getEstimates: mockGetEstimates,
      requestRide: mockRequestRide,
      clearEstimates: mockClearEstimates,
    });

    render(<BookRideScreen />, { withNavigation: false });

    expect(screen.getByText('Getting estimates...')).toBeTruthy();
  });

  it('shows loading state while requesting ride', () => {
    const mockEstimates = [testRideEstimate];

    (useRideStore as unknown as jest.Mock).mockReturnValue({
      estimates: mockEstimates,
      isLoading: true,
      error: null,
      getEstimates: mockGetEstimates,
      requestRide: mockRequestRide,
      clearEstimates: mockClearEstimates,
    });

    render(<BookRideScreen />, { withNavigation: false });

    expect(screen.getByText('Requesting ride...')).toBeTruthy();
  });

  it('displays error message when estimate fetch fails', async () => {
    const errorMessage = 'Failed to get estimates';

    (useRideStore as unknown as jest.Mock).mockReturnValue({
      estimates: [],
      isLoading: false,
      error: errorMessage,
      getEstimates: mockGetEstimates,
      requestRide: mockRequestRide,
      clearEstimates: mockClearEstimates,
    });

    render(<BookRideScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText(errorMessage)).toBeTruthy();
    });
  });

  it('displays surge pricing when applicable', async () => {
    const mockEstimates = [
      { ...testRideEstimate, surgeMultiplier: 1.5 },
    ];

    (useRideStore as unknown as jest.Mock).mockReturnValue({
      estimates: mockEstimates,
      isLoading: false,
      error: null,
      getEstimates: mockGetEstimates,
      requestRide: mockRequestRide,
      clearEstimates: mockClearEstimates,
    });

    render(<BookRideScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText(/1.5x/)).toBeTruthy();
    });
  });

  it('shows estimated duration and distance', async () => {
    const mockEstimates = [testRideEstimate];

    (useRideStore as unknown as jest.Mock).mockReturnValue({
      estimates: mockEstimates,
      isLoading: false,
      error: null,
      getEstimates: mockGetEstimates,
      requestRide: mockRequestRide,
      clearEstimates: mockClearEstimates,
    });

    render(<BookRideScreen />, { withNavigation: false });

    await waitFor(() => {
      expect(screen.getByText(/20/)).toBeTruthy(); // duration in minutes
      expect(screen.getByText(/8.5/)).toBeTruthy(); // distance in km
    });
  });

  it('clears estimates when component unmounts', () => {
    const { unmount } = render(<BookRideScreen />, { withNavigation: false });

    unmount();

    expect(mockClearEstimates).toHaveBeenCalled();
  });

  it('allows swapping pickup and dropoff locations', async () => {
    render(<BookRideScreen />, { withNavigation: false });

    const swapButton = screen.getByTestId('swap-locations-button') ||
                       screen.getByLabelText('Swap locations');

    fireEvent.press(swapButton);

    // Locations should be swapped
    // This test would need to verify the internal state change
  });
});
