import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the API lives. Set EXPO_PUBLIC_API_URL when building
 * (e.g. https://gohar-ai-api.<account>.workers.dev). No secrets here: the app holds none.
 */
function apiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  const fromConfig = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl;
  const url = fromEnv || fromConfig || (Platform.OS === 'android' ? 'http://10.0.2.2:8787' : 'http://localhost:8787');
  return url.replace(/\/$/, '');
}

export const API_URL = apiUrl();

/** Where the web app (and its privacy page) lives. Set EXPO_PUBLIC_WEB_URL when building. */
function webUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin;
  // The web app sits next to the API: gohar-ai-api.<name>.workers.dev -> gohar-ai.<name>.workers.dev
  return (process.env.EXPO_PUBLIC_WEB_URL || API_URL.replace('://gohar-ai-api.', '://gohar-ai.')).replace(/\/$/, '');
}
export const WEB_URL = webUrl();
export const PRIVACY_URL = `${WEB_URL}/privacy`;
export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
export const PLATFORM: 'android' | 'ios' | 'web' = Platform.OS === 'android' ? 'android' : Platform.OS === 'ios' ? 'ios' : 'web';
