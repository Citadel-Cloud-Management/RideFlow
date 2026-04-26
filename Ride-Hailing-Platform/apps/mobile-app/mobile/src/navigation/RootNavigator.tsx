import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useAuthStore } from '../store/authStore';
import { AuthNavigator } from './AuthNavigator';
import { RiderNavigator } from './RiderNavigator';
import { DriverNavigator } from './DriverNavigator';

export type RootStackParamList = {
  Auth: undefined;
  Rider: undefined;
  Driver: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const { isAuthenticated, user } = useAuthStore();

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {!isAuthenticated ? (
        <Stack.Screen name="Auth" component={AuthNavigator} />
      ) : user?.role === 'driver' ? (
        <Stack.Screen name="Driver" component={DriverNavigator} />
      ) : (
        <Stack.Screen name="Rider" component={RiderNavigator} />
      )}
    </Stack.Navigator>
  );
}
