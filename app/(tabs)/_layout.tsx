import { Tabs } from 'expo-router';
import * as QuickActions from 'expo-quick-actions';
import { useQuickActionRouting } from 'expo-quick-actions/router';
import { useEffect } from 'react';
import { FloatingTabBar } from '@/lib/TabBar';
import { useColors } from '@/lib/theme';

export default function TabsLayout() {
  const c = useColors();

  // Hold the app icon on the home screen to log something without opening
  // the app first. The hook has to live below the root layout, not in it.
  useQuickActionRouting();
  useEffect(() => {
    QuickActions.setItems([
      {
        id: 'add',
        title: 'Add expense',
        subtitle: 'Write it down now',
        icon: 'symbol:plus.circle',
        params: { href: '/txn' },
      },
      {
        id: 'scan',
        title: 'Where it went',
        icon: 'symbol:chart.pie',
        params: { href: '/report' },
      },
    ]).catch(() => {
      // Older Android launchers do not take shortcuts. Nothing breaks.
    });
  }, []);
  return (
    <Tabs
      // The bar draws itself. Everything about it lives in lib/TabBar.tsx.
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: c.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="txns" options={{ title: 'Records' }} />
      <Tabs.Screen name="budgets" options={{ title: 'Budgets' }} />
      <Tabs.Screen name="settings" options={{ title: 'More' }} />
    </Tabs>
  );
}
