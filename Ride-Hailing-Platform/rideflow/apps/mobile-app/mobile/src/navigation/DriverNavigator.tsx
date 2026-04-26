import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/Ionicons';

import { DriverHomeScreen } from '../screens/driver/DriverHomeScreen';
import { RideRequestScreen } from '../screens/driver/RideRequestScreen';
import { ActiveRideScreen } from '../screens/driver/ActiveRideScreen';
import { RideCompleteScreen } from '../screens/driver/RideCompleteScreen';
import { EarningsScreen } from '../screens/driver/EarningsScreen';
import { DriverProfileScreen } from '../screens/driver/DriverProfileScreen';
import { ChatScreen } from '../screens/common/ChatScreen';
import { NotificationsScreen } from '../screens/common/NotificationsScreen';

export type DriverStackParamList = {
  DriverTabs: undefined;
  RideRequest: { rideId: string; ride: any };
  ActiveRide: { rideId: string };
  RideComplete: { rideId: string };
  Chat: { rideId: string; participant?: any };
  Notifications: undefined;
};

export type DriverTabParamList = {
  Home: undefined;
  Earnings: undefined;
  Profile: undefined;
};

const Stack = createNativeStackNavigator<DriverStackParamList>();
const Tab = createBottomTabNavigator<DriverTabParamList>();

function DriverTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarIcon: ({ focused, color, size }) => {
          let iconName: string;

          switch (route.name) {
            case 'Home':
              iconName = focused ? 'car' : 'car-outline';
              break;
            case 'Earnings':
              iconName = focused ? 'wallet' : 'wallet-outline';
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
      <Tab.Screen name="Home" component={DriverHomeScreen} />
      <Tab.Screen name="Earnings" component={EarningsScreen} />
      <Tab.Screen name="Profile" component={DriverProfileScreen} />
    </Tab.Navigator>
  );
}

export function DriverNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="DriverTabs" component={DriverTabs} />
      <Stack.Screen name="RideRequest" component={RideRequestScreen} />
      <Stack.Screen name="ActiveRide" component={ActiveRideScreen} />
      <Stack.Screen name="RideComplete" component={RideCompleteScreen} />
      <Stack.Screen name="Chat" component={ChatScreen} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} />
    </Stack.Navigator>
  );
}
