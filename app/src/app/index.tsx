import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../components/ui';
import { openChat } from '../lib/nav';
import { useStore } from '../lib/store';
import { brand } from '../lib/theme';
import { hideWebLoader } from '../lib/webLoader';

const WEB = Platform.OS === 'web';
const NATIVE_DRIVER = !WEB;
/** Same size and place as the phone's own start screen (app.json, expo-splash-screen), so the change is invisible. */
const MARK = 200;

/**
 * Loading screen. The gem-and-book mark stays exactly where the phone's start screen
 * (or, on the web, public/index.html) put it; the name, tagline and loading dots appear
 * under it. Then it opens straight into the last chat if a book was chosen before.
 * A link like /?book=<id> (e.g. a QR on a specific book) opens that book's chat.
 */
export default function Splash() {
  const { ready, settings, catalog, catalogState, findBook, update, t } = useStore();
  const params = useLocalSearchParams<{ book?: string }>();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  // On the web the first page already showed the name, so only the tagline fades in there.
  const [words] = useState(() => new Animated.Value(WEB ? 1 : 0));
  const [tag] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const ease = Easing.out(Easing.cubic);
    Animated.parallel([
      Animated.timing(words, { toValue: 1, duration: 380, delay: 60, easing: ease, useNativeDriver: NATIVE_DRIVER }),
      Animated.timing(tag, { toValue: 1, duration: 380, delay: 160, easing: ease, useNativeDriver: NATIVE_DRIVER }),
    ]).start();
    return hideWebLoader; // leaving this screen: never leave the web start page on top
  }, [words, tag]);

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
    }, 650);
    return () => clearTimeout(timer);
  }, [ready, catalog, catalogState, params.book, settings.bookId, findBook, update]);

  const rise = (v: Animated.Value) => (still ? [] : [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }]);

  return (
    <View style={s.root} testID="splash" accessible accessibilityRole="progressbar" accessibilityLabel={`Gohar AI. ${t.loading}`}>
      <StatusBar style="light" />
      <Image
        source={require('../../assets/logo-mark.png')}
        style={s.mark}
        onLoad={hideWebLoader}
        onError={hideWebLoader}
        accessibilityIgnoresInvertColors
      />
      <View style={s.under} pointerEvents="none">
        <Animated.View style={{ opacity: words, transform: rise(words) }}>
          <AppText urdu={false} style={s.name}>
            Gohar <AppText urdu={false} style={s.ai}>AI</AppText>
          </AppText>
        </Animated.View>
        <Animated.View style={{ opacity: tag, transform: rise(tag) }}>
          <AppText style={s.tag}>{t.tagline}</AppText>
        </Animated.View>
        <Dots still={still} />
      </View>
      <View style={[s.bottom, { bottom: 24 + insets.bottom }]} pointerEvents="none">
        <AppText style={s.by}>{t.publisher}</AppText>
        <AppText urdu={false} style={s.made}>
          {t.madeBy}
        </AppText>
      </View>
    </View>
  );
}

/** Three gold dots that pulse one after another (still when the phone asks for less motion). */
function Dots({ still }: { still: boolean }) {
  const [p] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(Animated.timing(p, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: NATIVE_DRIVER }));
    loop.start();
    return () => loop.stop();
  }, [p, still]);
  return (
    <View style={s.dots}>
      {[0, 1, 2].map((k) => {
        const peak = 0.2 + k * 0.2;
        const range = [0, peak - 0.2, peak, peak + 0.2, 1];
        const style = still
          ? { opacity: 0.7 }
          : {
              opacity: p.interpolate({ inputRange: range, outputRange: [0.35, 0.35, 1, 0.35, 0.35] }),
              transform: [{ scale: p.interpolate({ inputRange: range, outputRange: [0.85, 0.85, 1, 0.85, 0.85] }) }],
            };
        return <Animated.View key={k} style={[s.dot, style]} />;
      })}
    </View>
  );
}

function useReducedMotion(): boolean {
  const [still, setStill] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => live && setStill(v))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return still;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: brand.green },
  mark: { position: 'absolute', left: '50%', top: '50%', width: MARK, height: MARK, marginLeft: -MARK / 2, marginTop: -MARK / 2 },
  under: { position: 'absolute', left: 24, right: 24, top: '50%', marginTop: MARK / 2 + 4, alignItems: 'center' },
  name: { color: brand.onGreen, fontSize: 32, lineHeight: 40, fontWeight: '700', letterSpacing: 0.3, textAlign: 'center' },
  ai: { color: brand.gold, fontSize: 32, lineHeight: 40, fontWeight: '700' },
  tag: { color: brand.onGreenSoft, fontSize: 15, lineHeight: 22, marginTop: 4, textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 24 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: brand.gold },
  bottom: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 2 },
  by: { textAlign: 'center', fontSize: 13, lineHeight: 18, letterSpacing: 0.4, color: brand.onGreenFaint },
  made: { textAlign: 'center', fontSize: 11, lineHeight: 15, letterSpacing: 0.3, color: 'rgba(255, 255, 255, 0.5)' },
});
