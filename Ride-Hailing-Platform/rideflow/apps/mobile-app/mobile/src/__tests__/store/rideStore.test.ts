import { renderHook, act, waitFor } from '@testing-library/react-native';
import { useRideStore } from '@/store/rideStore';
import { api } from '@/services/api';
import {
  testRide,
  testRideEstimate,
  testLocation,
  mockApiResponse,
  mockApiError,
} from '@/test/utils';

// Mock dependencies
jest.mock('@/services/api');

describe('rideStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset store state
    useRideStore.setState({
      currentRide: null,
      estimates: [],
      isLoading: false,
      error: null,
    });
  });

  describe('getEstimates', () => {
    it('successfully fetches ride estimates', async () => {
      const mockEstimates = [
        testRideEstimate,
        { ...testRideEstimate, vehicleType: 'premium', estimatedFare: 3500 },
      ];

      const mockResponse = mockApiResponse({ estimates: mockEstimates });
      (api.post as jest.Mock).mockResolvedValue(mockResponse);

      const { result } = renderHook(() => useRideStore());

      const pickup = { lat: 6.5244, lng: 3.3792 };
      const dropoff = { lat: 6.4541, lng: 3.3947 };

      await act(async () => {
        await result.current.getEstimates(pickup, dropoff);
      });

      expect(api.post).toHaveBeenCalledWith('/rides/estimate', {
        pickup,
        dropoff,
      });

      expect(result.current.estimates).toEqual(mockEstimates);
      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it('handles estimate fetch failure', async () => {
      const mockError = mockApiError('Failed to get estimates');
      (api.post as jest.Mock).mockRejectedValue(mockError);

      const { result } = renderHook(() => useRideStore());

      const pickup = { lat: 6.5244, lng: 3.3792 };
      const dropoff = { lat: 6.4541, lng: 3.3947 };

      await act(async () => {
        await result.current.getEstimates(pickup, dropoff);
      });

      expect(result.current.error).toBe('Failed to get estimates');
      expect(result.current.estimates).toEqual([]);
      expect(result.current.isLoading).toBe(false);
    });

    it('sets loading state during estimate fetch', async () => {
      (api.post as jest.Mock).mockImplementation(
        () => new Promise((resolve) => setTimeout(resolve, 100))
      );

      const { result } = renderHook(() => useRideStore());

      const pickup = { lat: 6.5244, lng: 3.3792 };
      const dropoff = { lat: 6.4541, lng: 3.3947 };

      act(() => {
        result.current.getEstimates(pickup, dropoff);
      });

      expect(result.current.isLoading).toBe(true);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });
  });

  describe('requestRide', () => {
    it('successfully requests a ride', async () => {
      const mockResponse = mockApiResponse({ ride: testRide });
      (api.post as jest.Mock).mockResolvedValue(mockResponse);

      const { result } = renderHook(() => useRideStore());

      const rideData = {
        pickup: testRide.pickup,
        dropoff: testRide.dropoff,
        pickupAddress: testRide.pickupAddress,
        dropoffAddress: testRide.dropoffAddress,
        vehicleType: 'standard',
      };

      let returnedRide;
      await act(async () => {
        returnedRide = await result.current.requestRide(rideData);
      });

      expect(api.post).toHaveBeenCalledWith('/rides', rideData);
      expect(result.current.currentRide).toEqual(testRide);
      expect(returnedRide).toEqual(testRide);
      expect(result.current.isLoading).toBe(false);
    });

    it('handles ride request failure', async () => {
      const mockError = mockApiError('Failed to request ride');
      (api.post as jest.Mock).mockRejectedValue(mockError);

      const { result } = renderHook(() => useRideStore());

      const rideData = {
        pickup: testRide.pickup,
        dropoff: testRide.dropoff,
        pickupAddress: testRide.pickupAddress,
        dropoffAddress: testRide.dropoffAddress,
        vehicleType: 'standard',
      };

      await act(async () => {
        try {
          await result.current.requestRide(rideData);
        } catch (error) {
          // Expected to throw
        }
      });

      expect(result.current.error).toBe('Failed to request ride');
      expect(result.current.currentRide).toBeNull();
      expect(result.current.isLoading).toBe(false);
    });

    it('sets loading state during ride request', async () => {
      (api.post as jest.Mock).mockImplementation(
        () => new Promise((resolve) => setTimeout(resolve, 100))
      );

      const { result } = renderHook(() => useRideStore());

      const rideData = {
        pickup: testRide.pickup,
        dropoff: testRide.dropoff,
        pickupAddress: testRide.pickupAddress,
        dropoffAddress: testRide.dropoffAddress,
        vehicleType: 'standard',
      };

      act(() => {
        result.current.requestRide(rideData);
      });

      expect(result.current.isLoading).toBe(true);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });
  });

  describe('cancelRide', () => {
    it('successfully cancels a ride', async () => {
      const mockResponse = mockApiResponse({});
      (api.post as jest.Mock).mockResolvedValue(mockResponse);

      useRideStore.setState({ currentRide: testRide });

      const { result } = renderHook(() => useRideStore());

      await act(async () => {
        await result.current.cancelRide(testRide.id, 'Changed my mind');
      });

      expect(api.post).toHaveBeenCalledWith(`/rides/${testRide.id}/cancel`, {
        reason: 'Changed my mind',
      });
      expect(result.current.currentRide).toBeNull();
      expect(result.current.isLoading).toBe(false);
    });

    it('handles ride cancellation failure', async () => {
      const mockError = mockApiError('Failed to cancel ride');
      (api.post as jest.Mock).mockRejectedValue(mockError);

      useRideStore.setState({ currentRide: testRide });

      const { result } = renderHook(() => useRideStore());

      await act(async () => {
        try {
          await result.current.cancelRide(testRide.id);
        } catch (error) {
          // Expected to throw
        }
      });

      expect(result.current.error).toBe('Failed to cancel ride');
      expect(result.current.currentRide).toEqual(testRide);
    });

    it('cancels ride without reason', async () => {
      const mockResponse = mockApiResponse({});
      (api.post as jest.Mock).mockResolvedValue(mockResponse);

      useRideStore.setState({ currentRide: testRide });

      const { result } = renderHook(() => useRideStore());

      await act(async () => {
        await result.current.cancelRide(testRide.id);
      });

      expect(api.post).toHaveBeenCalledWith(`/rides/${testRide.id}/cancel`, {
        reason: undefined,
      });
    });
  });

  describe('rateRide', () => {
    it('successfully rates a ride with review', async () => {
      const mockResponse = mockApiResponse({});
      (api.post as jest.Mock).mockResolvedValue(mockResponse);

      useRideStore.setState({ currentRide: testRide });

      const { result } = renderHook(() => useRideStore());

      await act(async () => {
        await result.current.rateRide(testRide.id, 5, 'Great ride!');
      });

      expect(api.post).toHaveBeenCalledWith(`/rides/${testRide.id}/rating`, {
        rating: 5,
        review: 'Great ride!',
      });
      expect(result.current.currentRide).toBeNull();
    });

    it('successfully rates a ride without review', async () => {
      const mockResponse = mockApiResponse({});
      (api.post as jest.Mock).mockResolvedValue(mockResponse);

      useRideStore.setState({ currentRide: testRide });

      const { result } = renderHook(() => useRideStore());

      await act(async () => {
        await result.current.rateRide(testRide.id, 4);
      });

      expect(api.post).toHaveBeenCalledWith(`/rides/${testRide.id}/rating`, {
        rating: 4,
        review: undefined,
      });
    });

    it('handles rating failure', async () => {
      const mockError = mockApiError('Failed to rate ride');
      (api.post as jest.Mock).mockRejectedValue(mockError);

      useRideStore.setState({ currentRide: testRide });

      const { result } = renderHook(() => useRideStore());

      await act(async () => {
        await result.current.rateRide(testRide.id, 5);
      });

      expect(result.current.error).toBe('Failed to rate ride');
    });
  });

  describe('setCurrentRide', () => {
    it('sets the current ride', () => {
      const { result } = renderHook(() => useRideStore());

      act(() => {
        result.current.setCurrentRide(testRide);
      });

      expect(result.current.currentRide).toEqual(testRide);
    });

    it('clears the current ride', () => {
      useRideStore.setState({ currentRide: testRide });

      const { result } = renderHook(() => useRideStore());

      act(() => {
        result.current.setCurrentRide(null);
      });

      expect(result.current.currentRide).toBeNull();
    });
  });

  describe('updateDriverLocation', () => {
    it('updates driver location and ETA', () => {
      useRideStore.setState({ currentRide: testRide });

      const { result } = renderHook(() => useRideStore());

      const newLocation = { lat: 6.5200, lng: 3.3800 };
      const newEta = 5;

      act(() => {
        result.current.updateDriverLocation(newLocation, newEta);
      });

      expect(result.current.currentRide).toEqual({
        ...testRide,
        driverLocation: newLocation,
        eta: newEta,
      });
    });

    it('does not update when there is no current ride', () => {
      const { result } = renderHook(() => useRideStore());

      const newLocation = { lat: 6.5200, lng: 3.3800 };
      const newEta = 5;

      act(() => {
        result.current.updateDriverLocation(newLocation, newEta);
      });

      expect(result.current.currentRide).toBeNull();
    });

    it('updates driver location multiple times', () => {
      useRideStore.setState({ currentRide: testRide });

      const { result } = renderHook(() => useRideStore());

      act(() => {
        result.current.updateDriverLocation({ lat: 6.5200, lng: 3.3800 }, 5);
      });

      expect(result.current.currentRide?.eta).toBe(5);

      act(() => {
        result.current.updateDriverLocation({ lat: 6.5210, lng: 3.3810 }, 3);
      });

      expect(result.current.currentRide?.eta).toBe(3);
      expect(result.current.currentRide?.driverLocation).toEqual({
        lat: 6.5210,
        lng: 3.3810,
      });
    });
  });

  describe('clearEstimates', () => {
    it('clears all estimates', () => {
      const mockEstimates = [testRideEstimate];
      useRideStore.setState({ estimates: mockEstimates });

      const { result } = renderHook(() => useRideStore());

      act(() => {
        result.current.clearEstimates();
      });

      expect(result.current.estimates).toEqual([]);
    });
  });

  describe('state management', () => {
    it('maintains independent state for different subscriptions', () => {
      const { result: result1 } = renderHook(() => useRideStore());
      const { result: result2 } = renderHook(() => useRideStore());

      act(() => {
        result1.current.setCurrentRide(testRide);
      });

      expect(result2.current.currentRide).toEqual(testRide);
    });

    it('clears error state on successful operation', async () => {
      useRideStore.setState({ error: 'Previous error' });

      const mockResponse = mockApiResponse({ estimates: [testRideEstimate] });
      (api.post as jest.Mock).mockResolvedValue(mockResponse);

      const { result } = renderHook(() => useRideStore());

      await act(async () => {
        await result.current.getEstimates(
          { lat: 6.5244, lng: 3.3792 },
          { lat: 6.4541, lng: 3.3947 }
        );
      });

      expect(result.current.error).toBeNull();
    });
  });
});
