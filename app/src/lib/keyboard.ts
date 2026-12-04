import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Whether the on-screen keyboard is open (phones). Used to drop the extra space kept for the
 * phone's gesture bar while the keyboard covers it, and to keep the newest message in view.
 */
export function useKeyboardOpen(onOpen?: () => void): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const a = Keyboard.addListener(showEvt, () => {
      setOpen(true);
      onOpen?.();
    });
    const b = Keyboard.addListener(hideEvt, () => setOpen(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, [onOpen]);
  return open;
}

/**
 * Web on phones: when the keyboard opens, the browser shows only part of the page (the
 * "visual viewport"). Fit the app into that part, so the typing box sits right above the
 * keyboard instead of behind it. Mostly for iPhone Safari; Android Chrome also gets
 * `interactive-widget=resizes-content` in public/index.html.
 */
export function useFitWebAppToKeyboard(): void {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const root = document.getElementById('root');
    if (!root) return;
    const fit = () => {
      const top = root.getBoundingClientRect().top + window.scrollY;
      const visible = Math.round(vv.height + vv.offsetTop - top);
      const full = window.innerHeight - top;
      // Only shrink when part of the page is hidden (keyboard open); otherwise use the normal layout.
      root.style.height = visible < full - 80 ? `${Math.max(240, visible)}px` : '';
      if (visible < full - 80) window.scrollTo(0, 0);
    };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    fit();
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
      root.style.height = '';
    };
  }, []);
}
