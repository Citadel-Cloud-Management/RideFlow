import { create } from 'zustand';
import { api } from '../services/api';

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  email?: string;
  relationship?: string;
  isPrimary: boolean;
  notifyOnSOS: boolean;
  notifyOnTripStart: boolean;
}

export interface SOSAlert {
  id: string;
  userId: string;
  userType: 'RIDER' | 'DRIVER';
  status: 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';
  alertType: 'EMERGENCY' | 'ACCIDENT' | 'HARASSMENT' | 'THREAT' | 'MEDICAL' | 'VEHICLE_ISSUE' | 'OTHER';
  location: {
    lat: number;
    lng: number;
    address?: string;
  };
  rideId?: string;
  createdAt: string;
}

export interface TripShare {
  id: string;
  rideId: string;
  shareCode: string;
  shareUrl: string;
  recipients: Array<{
    name: string;
    phone?: string;
    email?: string;
  }>;
  expiresAt: string;
  isActive: boolean;
}

export interface Incident {
  id: string;
  rideId?: string;
  incidentType: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  description: string;
  status: 'REPORTED' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED';
  createdAt: string;
}

export interface SafetyScore {
  score: number;
  factors: {
    rideCompletion: number;
    ratings: number;
    incidents: number;
    verification: number;
  };
  lastUpdated: string;
}

interface SafetyState {
  emergencyContacts: EmergencyContact[];
  activeSOSAlert: SOSAlert | null;
  activeTripShare: TripShare | null;
  incidents: Incident[];
  safetyScore: SafetyScore | null;
  isLoading: boolean;
  error: string | null;

  // SOS Actions
  triggerSOS: (location: { lat: number; lng: number; address?: string }, options?: {
    rideId?: string;
    alertType?: string;
  }) => Promise<SOSAlert>;

  // Emergency Contacts Actions
  fetchEmergencyContacts: () => Promise<void>;
  addEmergencyContact: (contact: Omit<EmergencyContact, 'id'>) => Promise<void>;
  removeEmergencyContact: (contactId: string) => Promise<void>;

  // Trip Sharing Actions
  createTripShare: (rideId: string, recipients: Array<{ name: string; phone?: string; email?: string }>) => Promise<TripShare>;
  stopTripShare: (shareId: string) => Promise<void>;

  // Incident Reporting
  reportIncident: (incident: {
    rideId?: string;
    reportedUserId?: string;
    reportedUserType?: 'RIDER' | 'DRIVER';
    incidentType: string;
    severity?: string;
    description: string;
    location?: string;
    latitude?: number;
    longitude?: number;
  }) => Promise<Incident>;
  fetchIncidents: () => Promise<void>;

  // Safety Score
  fetchSafetyScore: () => Promise<void>;

  clearError: () => void;
}

export const useSafetyStore = create<SafetyState>((set, get) => ({
  emergencyContacts: [],
  activeSOSAlert: null,
  activeTripShare: null,
  incidents: [],
  safetyScore: null,
  isLoading: false,
  error: null,

  triggerSOS: async (location, options = {}) => {
    try {
      set({ isLoading: true, error: null });

      const response = await api.post('/safety/sos', {
        latitude: location.lat,
        longitude: location.lng,
        address: location.address,
        rideId: options.rideId,
        alertType: options.alertType || 'EMERGENCY',
      });

      const alert = response.data.data;
      set({ activeSOSAlert: alert, isLoading: false });
      return alert;
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to trigger SOS',
        isLoading: false,
      });
      throw error;
    }
  },

  fetchEmergencyContacts: async () => {
    try {
      set({ isLoading: true, error: null });
      const response = await api.get('/safety/emergency-contacts');
      set({
        emergencyContacts: response.data.data,
        isLoading: false,
      });
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to fetch contacts',
        isLoading: false,
      });
    }
  },

  addEmergencyContact: async (contact) => {
    try {
      set({ isLoading: true, error: null });
      await api.post('/safety/emergency-contacts', contact);
      await get().fetchEmergencyContacts();
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to add contact',
        isLoading: false,
      });
      throw error;
    }
  },

  removeEmergencyContact: async (contactId) => {
    try {
      set({ isLoading: true, error: null });
      await api.delete(`/safety/emergency-contacts/${contactId}`);
      set((state) => ({
        emergencyContacts: state.emergencyContacts.filter(c => c.id !== contactId),
        isLoading: false,
      }));
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to remove contact',
        isLoading: false,
      });
      throw error;
    }
  },

  createTripShare: async (rideId, recipients) => {
    try {
      set({ isLoading: true, error: null });

      const response = await api.post('/safety/trip-share', {
        rideId,
        recipients,
        shareLocation: true,
        shareETA: true,
        shareDriverInfo: true,
        shareVehicleInfo: true,
      });

      const share = response.data.data;
      set({ activeTripShare: share, isLoading: false });
      return share;
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to share trip',
        isLoading: false,
      });
      throw error;
    }
  },

  stopTripShare: async (shareId) => {
    try {
      set({ isLoading: true, error: null });
      await api.delete(`/safety/trip-share/${shareId}`);
      set({ activeTripShare: null, isLoading: false });
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to stop sharing',
        isLoading: false,
      });
      throw error;
    }
  },

  reportIncident: async (incident) => {
    try {
      set({ isLoading: true, error: null });
      const response = await api.post('/safety/incidents', incident);
      const report = response.data.data;

      set((state) => ({
        incidents: [report, ...state.incidents],
        isLoading: false,
      }));

      return report;
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to report incident',
        isLoading: false,
      });
      throw error;
    }
  },

  fetchIncidents: async () => {
    try {
      set({ isLoading: true, error: null });
      const response = await api.get('/safety/incidents');
      set({
        incidents: response.data.data,
        isLoading: false,
      });
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to fetch incidents',
        isLoading: false,
      });
    }
  },

  fetchSafetyScore: async () => {
    try {
      const response = await api.get('/safety/score');
      set({ safetyScore: response.data.data });
    } catch (error: any) {
      set({ error: error.response?.data?.error || 'Failed to fetch safety score' });
    }
  },

  clearError: () => set({ error: null }),
}));
