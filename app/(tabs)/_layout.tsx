import { Tabs, useRouter } from 'expo-router';
import * as QuickActions from 'expo-quick-actions';
import { useQuickActionRouting } from 'expo-quick-actions/router';
import { useEffect, useState } from 'react';
import { FloatingTabBar } from '@/lib/TabBar';
import { useLocked } from '@/lib/Lock';
import { useColors } from '@/lib/theme';

export default function TabsLayout() {
  const c = useColors();
  const router = useRouter();
  const locked = useLocked();
  const [pending, setPending] = useState<string | null>(null);

  // Hold the app icon to log something without opening the app first. The
  // hook has to live below the root layout, not in it.
  //
  // Returning true stops it navigating by itself. It would otherwise fire
  // while the lock screen is up, and by the time you had unlocked, a second
  // trip through the handler had already taken you somewhere else. The href
  // is held here instead and used once, after the lock is down.
  useQuickActionRouting((action) => {
    const href = action?.params?.href;
    if (typeof href === 'string') setPending(href);
    return true;
  });

  useEffect(() => {
    if (locked || !pending) return;
    setPending(null);
    router.push(pending as never);
  }, [locked, pending, router]);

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
        id: 'report',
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
