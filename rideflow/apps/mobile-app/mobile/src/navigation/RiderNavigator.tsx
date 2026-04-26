import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/Ionicons';

import { HomeScreen } from '../screens/rider/HomeScreen';
import { BookRideScreen } from '../screens/rider/BookRideScreen';
import { RideTrackingScreen } from '../screens/rider/RideTrackingScreen';
import { RideHistoryScreen } from '../screens/rider/RideHistoryScreen';
import { ProfileScreen } from '../screens/rider/ProfileScreen';
import { PaymentMethodsScreen } from '../screens/rider/PaymentMethodsScreen';
import { SettingsScreen } from '../screens/rider/SettingsScreen';
import { SubscriptionScreen } from '../screens/rider/SubscriptionScreen';
import { PromoCodeScreen } from '../screens/rider/PromoCodeScreen';
import { TopUpWalletScreen } from '../screens/rider/TopUpWalletScreen';
import { SavedPlacesScreen } from '../screens/rider/SavedPlacesScreen';
import { LoyaltyScreen } from '../screens/rider/LoyaltyScreen';
import { SafetyScreen } from '../screens/rider/SafetyScreen';
import { NotificationSettingsScreen } from '../screens/rider/NotificationSettingsScreen';
import { ScheduleRideScreen } from '../screens/rider/ScheduleRideScreen';
import { TripSharingScreen } from '../screens/rider/TripSharingScreen';
import { ChatScreen } from '../screens/common/ChatScreen';
import { NotificationsScreen } from '../screens/common/NotificationsScreen';
import { RideRatingScreen } from '../screens/common/RideRatingScreen';

import { Location } from '../store/rideStore';

export type RiderStackParamList = {
  Home: undefined;
  RiderTabs: undefined;
  BookRide: {
    destination?: Location;
    destinationAddress?: string;
  };
  ScheduleRide: {
    pickup?: Location;
    dropoff?: Location;
    pickupAddress?: string;
    dropoffAddress?: string;
  };
  RideTracking: { rideId: string };
  RideHistory: { rideId?: string };
  RideRating: { rideId: string };
  TripSharing: { rideId: string; ride?: any };
  Chat: { rideId: string; participant?: any };
  Notifications: undefined;
  PaymentMethods: undefined;
  Settings: undefined;
  Subscription: undefined;
  PromoCode: undefined;
  TopUpWallet: undefined;
  SavedPlaces: undefined;
  Loyalty: undefined;
  Safety: undefined;
  NotificationSettings: undefined;
};

export type RiderTabParamList = {
  Home: undefined;
  Activity: undefined;
  Rewards: undefined;
  Profile: undefined;
};

const Stack = createNativeStackNavigator<RiderStackParamList>();
const Tab = createBottomTabNavigator<RiderTabParamList>();

function RiderTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarIcon: ({ focused, color, size }) => {
          let iconName: string;

          switch (route.name) {
            case 'Home':
              iconName = focused ? 'home' : 'home-outline';
              break;
            case 'Activity':
              iconName = focused ? 'time' : 'time-outline';
              break;
            case 'Rewards':
              iconName = focused ? 'gift' : 'gift-outline';
              break;
            case 'Profile':
              iconName = focused ? 'person' : 'person-outline';
              break;
            default:
              iconName = 'ellipse';
          }

          return <Icon name={iconName} size={size} color={color} />;
        },
        tabBarActiveTintColor: '#007AFF',
        tabBarInactiveTintColor: 'gray',
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Activity" component={RideHistoryScreen} />
      <Tab.Screen name="Rewards" component={LoyaltyScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

export function RiderNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="RiderTabs" component={RiderTabs} />
      <Stack.Screen name="BookRide" component={BookRideScreen} />
      <Stack.Screen name="ScheduleRide" component={ScheduleRideScreen} />
      <Stack.Screen name="RideTracking" component={RideTrackingScreen} />
      <Stack.Screen name="RideRating" component={RideRatingScreen} />
      <Stack.Screen name="TripSharing" component={TripSharingScreen} />
      <Stack.Screen name="Chat" component={ChatScreen} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} />
      <Stack.Screen name="PaymentMethods" component={PaymentMethodsScreen} />
      <Stack.Screen name="Settings" component={SettingsScreen} />
      <Stack.Screen name="Subscription" component={SubscriptionScreen} />
      <Stack.Screen name="PromoCode" component={PromoCodeScreen} />
      <Stack.Screen name="TopUpWallet" component={TopUpWalletScreen} />
      <Stack.Screen name="SavedPlaces" component={SavedPlacesScreen} />
      <Stack.Screen name="Loyalty" component={LoyaltyScreen} />
      <Stack.Screen name="Safety" component={SafetyScreen} />
      <Stack.Screen name="NotificationSettings" component={NotificationSettingsScreen} />
    </Stack.Navigator>
  );
}
