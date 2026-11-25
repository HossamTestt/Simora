import React from 'react';
import { useSessionStore } from './stores/sessionStore';
import LoginScreen from './screens/LoginScreen';
import ShiftOpenScreen from './screens/ShiftOpenScreen';
import POSScreen from './screens/POSScreen';
import ShiftCloseScreen from './screens/ShiftCloseScreen';

export default function App() {
  const { cashier, shift } = useSessionStore();

  // State machine:
  // 1. No cashier → LoginScreen
  // 2. Cashier logged in, no open shift → ShiftOpenScreen
  // 3. Cashier + open shift → POSScreen
  // ShiftCloseScreen is a modal overlay triggered from POSScreen

  if (!cashier) {
    return <LoginScreen />;
  }

  if (!shift || shift.status !== 'open') {
    return <ShiftOpenScreen />;
  }

  return <POSScreen />;
}
