import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Logo } from '../components/Logo';
import { AppText } from '../components/ui';
import { openChat } from '../lib/nav';
import { useStore } from '../lib/store';
import { colors, space } from '../lib/theme';

/**
 * Splash. Opens straight into the last chat if a book was chosen before.
 * A link like /?book=<id> (e.g. a QR on a specific book) opens that book's chat.
 */
export default function Splash() {
  const { ready, settings, catalog, catalogState, findBook, update, t } = useStore();
  const params = useLocalSearchParams<{ book?: string }>();

  useEffect(() => {
    if (!ready) return;
    const wanted = typeof params.book === 'string' ? params.book : null;
    if (wanted) {
      if (!catalog && catalogState === 'loading') return; // wait for the books list
      const info = findBook(wanted);
      if (info) {
        update({ bookId: info.book.id, classId: info.cls.id, subjectId: info.subject.id });
        const timer = setTimeout(openChat, 250);
        return () => clearTimeout(timer);
      }
    }
    const timer = setTimeout(() => {
      if (settings.bookId) openChat();
      else router.replace('/class');
    }, 450);
    return () => clearTimeout(timer);
  }, [ready, catalog, catalogState, params.book, settings.bookId, findBook, update]);

  return (
    <View style={s.root} testID="splash">
      <Logo size={88} />
      <AppText style={s.tag}>{t.tagline}</AppText>
      <ActivityIndicator color={colors.accent} style={{ marginTop: space.xl }} />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, padding: space.xl },
  tag: { color: colors.muted, marginTop: space.sm, textAlign: 'center' },
});
