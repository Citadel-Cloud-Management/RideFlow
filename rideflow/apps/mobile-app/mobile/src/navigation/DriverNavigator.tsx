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
import { WithdrawalScreen } from '../screens/driver/WithdrawalScreen';
import { EarningsHistoryScreen } from '../screens/driver/EarningsHistoryScreen';
import { TransactionHistoryScreen } from '../screens/driver/TransactionHistoryScreen';
import { EditVehicleScreen } from '../screens/driver/EditVehicleScreen';
import { DriverSettingsScreen } from '../screens/driver/DriverSettingsScreen';
import { HelpCenterScreen } from '../screens/driver/HelpCenterScreen';

export type DriverStackParamList = {
  DriverTabs: undefined;
  RideRequest: { rideId: string; ride: any };
  ActiveRide: { rideId: string };
  RideComplete: { rideId: string };
  Chat: { rideId: string; participant?: any };
  Notifications: undefined;
  Withdrawal: { balance?: number };
  EarningsHistory: undefined;
  TransactionHistory: undefined;
  EditVehicle: undefined;
  Settings: undefined;
  HelpCenter: undefined;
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
      <Stack.Screen name="Withdrawal" component={WithdrawalScreen} />
      <Stack.Screen name="EarningsHistory" component={EarningsHistoryScreen} />
      <Stack.Screen name="TransactionHistory" component={TransactionHistoryScreen} />
      <Stack.Screen name="EditVehicle" component={EditVehicleScreen} />
      <Stack.Screen name="Settings" component={DriverSettingsScreen} />
      <Stack.Screen name="HelpCenter" component={HelpCenterScreen} />
    </Stack.Navigator>
  );
}
