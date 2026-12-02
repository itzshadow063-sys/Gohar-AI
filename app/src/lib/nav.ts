import { router } from 'expo-router';

/** Opens the chat as the new home screen (so Back on Android leaves the app instead of going to the choosers). */
export function openChat(): void {
  try {
    if (router.canDismiss()) router.dismissAll();
  } catch {
    /* nothing to dismiss */
  }
  router.replace('/chat');
}
