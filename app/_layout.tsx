import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense, useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { migrate, runRecurring } from '@/lib/db';
import { DialogHost, ToastHost } from '@/lib/feedback';
import { Lock } from '@/lib/Lock';
import { refreshReminder } from '@/lib/reminder';
import { fontsToLoad, type, useColors, useIsDark } from '@/lib/theme';

function Loading() {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={c.subtleFg} />
    </View>
  );
}

// Hold the native splash until the rounded face is there. A flash of the
// system font is the one thing that gives away a borrowed look.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const c = useColors();
  const dark = useIsDark();
  const [fontsReady] = useFonts(fontsToLoad);

  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync();
  }, [fontsReady]);

  if (!fontsReady) return null;

  return (
    <SafeAreaProvider>
      <Suspense fallback={<Loading />}>
        <SQLiteProvider
          databaseName="tabi.db"
          useSuspense
          onInit={async (db) => {
            migrate(db);
            // Each launch, make the records the rules owe. No background job.
            runRecurring(db);
            // Push the backup reminder out from the last export. Never asks
            // for permission here, only refreshes one already granted.
            refreshReminder(db).catch(() => {});
          }}
        >
          <StatusBar style={dark ? 'light' : 'dark'} />
          <Lock>
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: c.background },
              headerTintColor: c.fg,
              headerTitleStyle: type.header,
              headerShadowVisible: false,
              contentStyle: { backgroundColor: c.background },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            {/* A native bottom sheet, so the form sits where the thumb is. */}
            <Stack.Screen
              name="txn"
              options={{
                // A plain modal, not a formSheet. The sheet is its own native
                // container, so safe-area insets came back as zero inside it
                // and the save button sat on the gesture bar, and Android's
                // adjustResize never reached the form so the keyboard covered
                // it. It was 94% of the screen anyway.
                presentation: 'modal',
                headerShown: false,
              }}
            />
            <Stack.Screen name="rule" options={{ title: 'Repeating' }} />
            <Stack.Screen name="report" options={{ title: 'Where it went' }} />
            <Stack.Screen name="utang" options={{ title: 'Utang' }} />
            <Stack.Screen name="goals" options={{ title: 'Goals' }} />
            <Stack.Screen name="account" options={{ title: 'Account' }} />
          </Stack>
          </Lock>
          {/* Both draw the same on iOS and Android, unlike Alert and a system toast. */}
          <DialogHost />
          <ToastHost />
        </SQLiteProvider>
      </Suspense>
    </SafeAreaProvider>
  );
}
