import { Image, type ImageSourcePropType, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useStore } from '../lib/store';
import { colors, radius, space } from '../lib/theme';
import type { Tone } from '../lib/tones';
import { AppText, Icon, type IconName } from './ui';

export interface Choice {
  id: string;
  label: string;
  sub?: string;
  /** Icon on the coloured tile. */
  icon?: IconName;
  /** Short text on the coloured tile instead of an icon (a class number). */
  badge?: string;
  /** Card colours. Without one, the card is plain white with an accent icon. */
  tone?: Tone;
  /** The book's cover picture, shown at the top of the card instead of the icon tile. */
  cover?: ImageSourcePropType;
}

/** Large tappable cards in a grid (2 columns on phones, more on wide screens). */
export function ChoiceGrid({ items, onPick, testIDPrefix }: { items: Choice[]; onPick: (id: string) => void; testIDPrefix: string }) {
  const { width } = useWindowDimensions();
  const { rtl } = useStore();
  const cols = width >= 900 ? 4 : width >= 600 ? 3 : 2;
  const gap = space.md;
  const inner = Math.min(width, 720) - space.lg * 2;
  const cardW = Math.floor((inner - gap * (cols - 1)) / cols);
  return (
    <View style={[s.grid, { gap, flexDirection: rtl ? 'row-reverse' : 'row' }]}>
      {items.map((it) => {
        const tone = it.tone;
        const hasTile = !it.cover && !!(it.icon || it.badge);
        return (
          <Pressable
            key={it.id}
            testID={`${testIDPrefix}-${it.id}`}
            accessibilityRole="button"
            accessibilityLabel={it.sub ? `${it.label}, ${it.sub}` : it.label}
            onPress={() => onPick(it.id)}
            style={({ pressed }) => [
              s.card,
              { width: cardW },
              tone && { backgroundColor: tone.bg, borderColor: tone.bg },
              pressed && (tone ? s.pressedTone : s.pressed),
            ]}
          >
            {it.cover ? (
              <View style={s.coverBox}>
                <Image source={it.cover} style={s.cover} resizeMode="contain" accessibilityIgnoresInvertColors />
              </View>
            ) : null}
            {hasTile ? (
              <View style={[s.tile, { alignSelf: rtl ? 'flex-end' : 'flex-start' }, tone ? { backgroundColor: tone.fg } : s.tilePlain]}>
                {it.badge ? (
                  <AppText urdu={false} style={[s.badge, it.badge.length > 2 && { fontSize: 17 }]} numberOfLines={1}>
                    {it.badge}
                  </AppText>
                ) : (
                  <Icon name={it.icon!} size={24} color={tone ? '#FFFFFF' : colors.accent} />
                )}
              </View>
            ) : null}
            <AppText style={[s.label, !hasTile && s.labelBig]} numberOfLines={2}>
              {it.label}
            </AppText>
            {it.sub ? (
              <AppText style={s.sub} numberOfLines={2}>
                {it.sub}
              </AppText>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Grey placeholder cards while the books load. */
export function ChoiceSkeleton({ count = 6 }: { count?: number }) {
  const { width } = useWindowDimensions();
  const cols = width >= 900 ? 4 : width >= 600 ? 3 : 2;
  const inner = Math.min(width, 720) - space.lg * 2;
  const cardW = Math.floor((inner - space.md * (cols - 1)) / cols);
  return (
    <View style={[s.grid, { gap: space.md, flexDirection: 'row' }]} testID="skeleton">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[s.card, { width: cardW, backgroundColor: colors.surface, borderColor: colors.surface }]} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexWrap: 'wrap' },
  card: {
    minHeight: 112,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    padding: space.lg,
    justifyContent: 'center',
    gap: space.sm + 2,
  },
  coverBox: { width: '100%', aspectRatio: 3 / 4, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#FFFFFF' },
  cover: { width: '100%', height: '100%' },
  pressed: { backgroundColor: colors.surfaceStrong, transform: [{ scale: 0.985 }] },
  pressedTone: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  tile: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tilePlain: { backgroundColor: colors.accentSoft },
  badge: { color: '#FFFFFF', fontSize: 21, lineHeight: 26, fontWeight: '800' },
  label: { fontSize: 17, lineHeight: 23, fontWeight: '700', color: colors.ink },
  labelBig: { fontSize: 20 },
  sub: { fontSize: 13, color: colors.inkSoft },
});
