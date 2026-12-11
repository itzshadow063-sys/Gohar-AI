import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { colors, radius, space, TAP, type } from '../lib/theme';
import { Logo } from './Logo';
import { AppText, Banner, IconButton } from './ui';

/** English / اردو switch, always reachable on the choose screens. */
export function LangToggle() {
  const { settings, update } = useStore();
  const next = settings.uiLang === 'en' ? 'ur' : 'en';
  return (
    <Pressable
      testID="lang-toggle"
      accessibilityRole="button"
      accessibilityLabel={next === 'ur' ? 'اردو' : 'English'}
      onPress={() => update({ uiLang: next })}
      style={({ pressed }) => [s.lang, pressed && { backgroundColor: colors.surface }]}
    >
      <AppText urdu={next === 'ur'} style={{ fontSize: 15, fontWeight: '600', color: colors.accent }}>
        {next === 'ur' ? 'اردو' : 'English'}
      </AppText>
    </Pressable>
  );
}

/** Page frame for the choose screens: back button, title, language switch, banners. */
export function ChooseShell({ title, hint, back, children, testID }: { title: string; hint?: string; back?: boolean; children: ReactNode; testID?: string }) {
  const insets = useSafeAreaInsets();
  const { t, rtl, offline, reloadCatalog } = useStore();
  return (
    <View style={[s.root, { paddingTop: insets.top }]} testID={testID}>
      <View style={[s.top, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
        {back ? (
          <IconButton testID="back" name={rtl ? 'arrow-forward' : 'arrow-back'} label={t.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/class'))} />
        ) : (
          <View style={{ width: TAP, alignItems: 'center' }}>
            <Logo size={32} showName={false} />
          </View>
        )}
        <View style={{ flex: 1 }} />
        <LangToggle />
      </View>
      {offline ? <Banner tone="warn" text={t.offline} action={t.retry} onPress={reloadCatalog} testID="offline-banner" /> : null}
      <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + space.xl }]} keyboardShouldPersistTaps="handled">
        <Image
          testID="elevated-logo"
          source={require('../../assets/elevated.jpg')}
          style={s.series}
          resizeMode="contain"
          accessibilityLabel="Elevated books"
        />
        <AppText style={[type.title, s.title, rtl && { textAlign: 'right' }]}>{title}</AppText>
        {hint ? <AppText style={[s.hint, rtl && { textAlign: 'right' }]}>{hint}</AppText> : null}
        {children}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { height: TAP + space.md, alignItems: 'center', paddingHorizontal: space.sm },
  lang: { minHeight: TAP - 8, minWidth: TAP + 24, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: space.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  /** The Elevated book series logo, above the class / subject / book choices. */
  series: { width: 220, height: 123, alignSelf: 'center', marginTop: space.xs, marginBottom: space.xs },
  title: { marginTop: space.sm, marginBottom: space.xs },
  hint: { color: colors.muted, marginBottom: space.md },
});
