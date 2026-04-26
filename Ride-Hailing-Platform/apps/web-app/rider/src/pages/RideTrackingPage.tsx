import { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import { useRideTracking } from '../hooks/useRideTracking';
import 'leaflet/dist/leaflet.css';

// Fix Leaflet default marker icons
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// Custom marker icons
const createIcon = (color: string, size: number = 30) => {
  return L.divIcon({
    className: 'custom-marker',
    html: `<div style="
      background-color: ${color};
      width: ${size}px;
      height: ${size}px;
      border-radius: 50%;
      border: 3px solid white;
      box-shadow: 0 2px 8px rgba(0,0,0,0.3);
    "></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
};

const pickupIcon = createIcon('#22c55e', 30); // Green
const dropoffIcon = createIcon('#ef4444', 30); // Red
const driverIcon = createIcon('#3b82f6', 35); // Blue (larger)

// Component to update map view
function MapUpdater({ center, zoom }: { center: [number, number]; zoom?: number }) {
  const map = useMap();

  useEffect(() => {
    if (center) {
      map.setView(center, zoom || map.getZoom());
    }
  }, [center, zoom, map]);

  return null;
}

// Status badge component
function StatusBadge({ status }: { status: string }) {
  const statusConfig: Record<string, { label: string; color: string; bgColor: string }> = {
    pending: { label: 'Finding Driver', color: 'text-yellow-800', bgColor: 'bg-yellow-100' },
    driver_assigned: { label: 'Driver Assigned', color: 'text-blue-800', bgColor: 'bg-blue-100' },
    driver_arrived: { label: 'Driver Arrived', color: 'text-green-800', bgColor: 'bg-green-100' },
    in_progress: { label: 'On Trip', color: 'text-purple-800', bgColor: 'bg-purple-100' },
    completed: { label: 'Completed', color: 'text-gray-800', bgColor: 'bg-gray-100' },
    cancelled: { label: 'Cancelled', color: 'text-red-800', bgColor: 'bg-red-100' },
  };

  const config = statusConfig[status] || { label: status, color: 'text-gray-800', bgColor: 'bg-gray-100' };

  return (
    <span className={`px-3 py-1 rounded-full text-sm font-medium ${config.color} ${config.bgColor}`}>
      {config.label}
    </span>
  );
}

// ETA display component
function ETADisplay({ eta, status }: { eta: number | null; status: string | null }) {
  if (!eta || status === 'completed' || status === 'cancelled') return null;

  const minutes = Math.ceil(eta / 60);
  const label = status === 'in_progress' ? 'Arriving in' : 'Driver arrives in';

  return (
    <div className="text-center">
      <p className="text-sm text-gray-600">{label}</p>
      <p className="text-3xl font-bold text-blue-600">
        {minutes} <span className="text-lg font-normal">min</span>
      </p>
    </div>
  );
}

// Driver info card component
function DriverCard({ driver }: { driver: any }) {
  if (!driver) return null;

  return (
    <div className="bg-white rounded-xl shadow-lg p-4 flex items-center space-x-4">
      <div className="w-16 h-16 bg-gray-200 rounded-full flex items-center justify-center">
        <svg className="w-10 h-10 text-gray-400" fill="currentColor" viewBox="0 0 24 24">
          <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
        </svg>
      </div>
      <div className="flex-1">
        <h3 className="font-semibold text-lg">{driver.firstName} {driver.lastName}</h3>
        <div className="flex items-center space-x-2 text-sm text-gray-600">
          <span className="flex items-center">
            <svg className="w-4 h-4 text-yellow-500 mr-1" fill="currentColor" viewBox="0 0 20 20">
              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
            </svg>
            {driver.rating?.toFixed(1) || '5.0'}
          </span>
        </div>
        {driver.vehicle && (
          <p className="text-sm text-gray-500 mt-1">
            {driver.vehicle.color} {driver.vehicle.make} {driver.vehicle.model} • {driver.vehicle.licensePlate}
          </p>
        )}
      </div>
      <div className="flex flex-col space-y-2">
        <a
          href={`tel:${driver.phone}`}
          className="p-3 bg-green-500 text-white rounded-full hover:bg-green-600"
        >
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
            <path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
          </svg>
        </a>
        <button className="p-3 bg-gray-100 text-gray-600 rounded-full hover:bg-gray-200">
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
            <path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-2 12H6v-2h12v2zm0-3H6V9h12v2zm0-3H6V6h12v2z" />
          </svg>
        </button>
      </div>
    </div>
  );
}

export default function RideTrackingPage() {
  const { rideId } = useParams<{ rideId: string }>();
  const navigate = useNavigate();
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const {
    isConnected,
    isLoading,
    error,
    ride,
    driverLocation,
    eta,
    rideStatus,
    cancelRide,
    rateRide,
    refreshStatus,
  } = useRideTracking(rideId);

  // Calculate map center and bounds
  const mapConfig = useMemo(() => {
    const points: [number, number][] = [];

    if (ride?.pickup) {
      points.push([ride.pickup.lat, ride.pickup.lng]);
    }
    if (ride?.dropoff) {
      points.push([ride.dropoff.lat, ride.dropoff.lng]);
    }
    if (driverLocation?.location) {
      points.push([driverLocation.location.lat, driverLocation.location.lng]);
    }

    if (points.length === 0) {
      return { center: [6.5244, 3.3792] as [number, number], zoom: 13 };
    }

    // Calculate center
    const avgLat = points.reduce((sum, p) => sum + p[0], 0) / points.length;
    const avgLng = points.reduce((sum, p) => sum + p[1], 0) / points.length;

    // Focus on driver if in transit
    if (driverLocation?.location && rideStatus === 'in_progress') {
      return {
        center: [driverLocation.location.lat, driverLocation.location.lng] as [number, number],
        zoom: 15,
      };
    }

    return { center: [avgLat, avgLng] as [number, number], zoom: 14 };
  }, [ride, driverLocation, rideStatus]);

  // Route line coordinates
  const routeLine = useMemo(() => {
    const points: [number, number][] = [];

    if (driverLocation?.location) {
      points.push([driverLocation.location.lat, driverLocation.location.lng]);
    }
    if (ride?.pickup && rideStatus !== 'in_progress') {
      points.push([ride.pickup.lat, ride.pickup.lng]);
    }
    if (ride?.dropoff && rideStatus === 'in_progress') {
      points.push([ride.dropoff.lat, ride.dropoff.lng]);
    }

    return points;
  }, [ride, driverLocation, rideStatus]);

  const handleCancelRide = () => {
    cancelRide(cancelReason);
    setShowCancelModal(false);
    setCancelReason('');
  };

  // Redirect if no rideId
  if (!rideId) {
    navigate('/');
    return null;
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <header className="bg-white shadow-sm px-4 py-3 flex items-center justify-between">
        <button
          onClick={() => navigate('/')}
          className="p-2 rounded-full hover:bg-gray-100"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <h1 className="text-lg font-semibold">Track Your Ride</h1>
        <button
          onClick={refreshStatus}
          className="p-2 rounded-full hover:bg-gray-100"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        </button>
      </header>

      {/* Connection status */}
      {!isConnected && (
        <div className="bg-yellow-50 px-4 py-2 text-center text-yellow-800 text-sm">
          Reconnecting to server...
        </div>
      )}

      {/* Error message */}
      {error && (
        <div className="bg-red-50 px-4 py-2 text-center text-red-800 text-sm">
          {error}
        </div>
      )}

      {/* Map */}
      <div className="flex-1 relative">
        <MapContainer
          center={mapConfig.center}
          zoom={mapConfig.zoom}
          className="h-full w-full"
          zoomControl={false}
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          />

          <MapUpdater center={mapConfig.center} zoom={mapConfig.zoom} />

          {/* Pickup marker */}
          {ride?.pickup && (
            <Marker position={[ride.pickup.lat, ride.pickup.lng]} icon={pickupIcon}>
              <Popup>
                <strong>Pickup</strong>
                <br />
                {ride.pickup.address}
              </Popup>
            </Marker>
          )}

          {/* Dropoff marker */}
          {ride?.dropoff && (
            <Marker position={[ride.dropoff.lat, ride.dropoff.lng]} icon={dropoffIcon}>
              <Popup>
                <strong>Dropoff</strong>
                <br />
                {ride.dropoff.address}
              </Popup>
            </Marker>
          )}

          {/* Driver marker */}
          {driverLocation?.location && (
            <Marker
              position={[driverLocation.location.lat, driverLocation.location.lng]}
              icon={driverIcon}
            >
              <Popup>
                <strong>Your Driver</strong>
                <br />
                {eta ? `${Math.ceil(eta / 60)} min away` : 'On the way'}
              </Popup>
            </Marker>
          )}

          {/* Route line */}
          {routeLine.length >= 2 && (
            <Polyline
              positions={routeLine}
              color="#3b82f6"
              weight={4}
              opacity={0.7}
              dashArray="10, 10"
            />
          )}
        </MapContainer>

        {/* Loading overlay */}
        {isLoading && (
          <div className="absolute inset-0 bg-white/70 flex items-center justify-center">
            <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-600 border-t-transparent"></div>
          </div>
        )}
      </div>

      {/* Bottom panel */}
      <div className="bg-white rounded-t-3xl shadow-lg -mt-6 relative z-10 px-4 py-6 space-y-4">
        {/* Status and ETA */}
        <div className="flex items-center justify-between">
          <StatusBadge status={rideStatus || 'pending'} />
          <ETADisplay eta={eta} status={rideStatus} />
        </div>

        {/* Driver info */}
        {ride?.driver && <DriverCard driver={ride.driver} />}

        {/* Ride details */}
        {ride && (
          <div className="space-y-3 pt-2 border-t">
            <div className="flex items-start space-x-3">
              <div className="w-3 h-3 bg-green-500 rounded-full mt-1.5"></div>
              <div>
                <p className="text-sm text-gray-500">Pickup</p>
                <p className="font-medium">{ride.pickup.address}</p>
              </div>
            </div>
            <div className="flex items-start space-x-3">
              <div className="w-3 h-3 bg-red-500 rounded-full mt-1.5"></div>
              <div>
                <p className="text-sm text-gray-500">Dropoff</p>
                <p className="font-medium">{ride.dropoff.address}</p>
              </div>
            </div>
          </div>
        )}

        {/* Fare info */}
        {ride?.fare && (
          <div className="flex justify-between items-center py-3 border-t">
            <span className="text-gray-600">Estimated Fare</span>
            <span className="text-xl font-bold">₦{ride.fare.toLocaleString()}</span>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex space-x-3">
          {rideStatus !== 'completed' && rideStatus !== 'cancelled' && (
            <button
              onClick={() => setShowCancelModal(true)}
              className="flex-1 py-3 border border-red-500 text-red-500 rounded-xl font-medium hover:bg-red-50"
            >
              Cancel Ride
            </button>
          )}

          {rideStatus === 'completed' && (
            <button
              onClick={() => navigate(`/rate/${rideId}`)}
              className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700"
            >
              Rate Your Ride
            </button>
          )}
        </div>
      </div>

      {/* Cancel modal */}
      {showCancelModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md">
            <h2 className="text-xl font-semibold mb-4">Cancel Ride?</h2>
            <p className="text-gray-600 mb-4">
              Are you sure you want to cancel this ride? Cancellation fees may apply.
            </p>
            <textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason for cancellation (optional)"
              className="w-full border rounded-xl p-3 mb-4 resize-none h-24"
            />
            <div className="flex space-x-3">
              <button
                onClick={() => setShowCancelModal(false)}
                className="flex-1 py-3 border border-gray-300 rounded-xl font-medium"
              >
                Keep Ride
              </button>
              <button
                onClick={handleCancelRide}
                className="flex-1 py-3 bg-red-500 text-white rounded-xl font-medium"
              >
                Cancel Ride
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
