import { Platform } from 'react-native';

/**
 * On the web, public/index.html shows the loading screen before the app's code has arrived.
 * The app calls this once its own loading screen (which looks the same) is ready, or when it
 * opens straight on another page. The first screen fades away and is removed.
 */
export function hideWebLoader(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const el = document.getElementById('gohar-loader');
  if (!el || el.dataset.hiding) return;
  el.dataset.hiding = '1';
  el.style.opacity = '0';
  el.style.pointerEvents = 'none';
  setTimeout(() => el.remove(), 260);
}
