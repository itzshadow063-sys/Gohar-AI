import { router } from 'expo-router';
import type { IconName } from '../components/ui';

/** Opens the chat as the new home screen (so Back on Android leaves the app instead of going to the choosers). */
export function openChat(): void {
  try {
    if (router.canDismiss()) router.dismissAll();
  } catch {
    /* nothing to dismiss */
  }
  router.replace('/chat');
}

const SUBJECT_ICONS: Record<string, IconName> = {
  text: 'text-outline',
  pen: 'create-outline',
  calculator: 'calculator-outline',
  flask: 'flask-outline',
  globe: 'earth-outline',
  moon: 'moon-outline',
  heart: 'heart-outline',
  laptop: 'laptop-outline',
  bulb: 'bulb-outline',
  flag: 'flag-outline',
  time: 'time-outline',
  map: 'map-outline',
  magnet: 'magnet-outline',
  beaker: 'beaker-outline',
  leaf: 'leaf-outline',
  brush: 'brush-outline',
  book: 'book-outline',
};

export function subjectIcon(key: string): IconName {
  return SUBJECT_ICONS[key] ?? 'book-outline';
}
