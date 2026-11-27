import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useStore } from '../lib/store';
import { colors, radius, space } from '../lib/theme';
import { AppText, Icon, type IconName } from './ui';

export interface Choice {
  id: string;
  label: string;
  sub?: string;
  icon?: IconName;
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
      {items.map((it) => (
        <Pressable
          key={it.id}
          testID={`${testIDPrefix}-${it.id}`}
          accessibilityRole="button"
          accessibilityLabel={it.label}
          onPress={() => onPick(it.id)}
          style={({ pressed }) => [s.card, { width: cardW }, pressed && { backgroundColor: colors.surfaceStrong, transform: [{ scale: 0.985 }] }]}
        >
          {it.icon ? (
            <View style={s.icon}>
              <Icon name={it.icon} size={22} color={colors.accent} />
            </View>
          ) : null}
          <AppText style={[s.label, !it.icon && s.labelBig]} numberOfLines={2}>
            {it.label}
          </AppText>
          {it.sub ? (
            <AppText style={s.sub} numberOfLines={2}>
              {it.sub}
            </AppText>
          ) : null}
        </Pressable>
      ))}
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
    minHeight: 96,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    padding: space.lg,
    justifyContent: 'center',
    gap: space.sm,
  },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 17, fontWeight: '600' },
  labelBig: { fontSize: 20 },
  sub: { fontSize: 13, color: colors.muted },
});
