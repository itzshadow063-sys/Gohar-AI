import { NotoNastaliqUrdu_400Regular } from '@expo-google-fonts/noto-nastaliq-urdu/400Regular';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StoreProvider } from '../lib/store';
import { colors } from '../lib/theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  // On phones the Urdu font is inside the app. On the web it is downloaded only when Urdu is
  // first shown (see ensureUrduFont), to save data on slow connections.
  const [loaded, error] = useFonts(Platform.OS === 'web' ? {} : { NotoNastaliqUrdu_400Regular });
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, [loaded, error]);

  return (
    <SafeAreaProvider>
      <StoreProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }} />
      </StoreProvider>
    </SafeAreaProvider>
  );
}
