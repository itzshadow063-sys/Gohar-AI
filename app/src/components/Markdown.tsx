import { memo, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { isUrduText } from '../lib/i18n';
import { parseMarkdown, type Inline } from '../lib/markdown';
import { colors, radius, space } from '../lib/theme';
import { AppText } from './ui';

function Inlines({ items, urdu }: { items: Inline[]; urdu: boolean }) {
  return (
    <>
      {items.map((it, i) => (
        <AppText
          key={i}
          urdu={urdu}
          style={[it.bold && { fontWeight: '700' }, it.italic && { fontStyle: 'italic' }, it.code && { fontFamily: 'monospace', backgroundColor: colors.surface }]}
        >
          {it.text}
        </AppText>
      ))}
    </>
  );
}

/** Answer text: plain text with clean lists, tables and maths. */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  const urdu = isUrduText(text);
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  const dir = urdu ? 'row-reverse' : 'row';
  return (
    <View style={{ gap: space.sm }}>
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'heading':
            return (
              <AppText key={i} urdu={urdu} style={{ fontSize: b.level <= 2 ? 18 : 16, fontWeight: '700', marginTop: i ? space.xs : 0 }}>
                <Inlines items={b.inlines} urdu={urdu} />
              </AppText>
            );
          case 'paragraph':
            return (
              <AppText key={i} urdu={urdu}>
                <Inlines items={b.inlines} urdu={urdu} />
              </AppText>
            );
          case 'list':
            return (
              <View key={i} style={{ gap: space.xs }}>
                {b.items.map((it, j) => (
                  <View key={j} style={{ flexDirection: dir, gap: space.sm }}>
                    <AppText urdu={urdu} style={{ minWidth: b.ordered ? 22 : 12, color: colors.inkSoft }}>
                      {it.marker}
                    </AppText>
                    <AppText urdu={urdu} style={{ flex: 1 }}>
                      <Inlines items={it.inlines} urdu={urdu} />
                    </AppText>
                  </View>
                ))}
              </View>
            );
          case 'table':
            return (
              <ScrollView key={i} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
                <View style={s.table}>
                  {[b.header, ...b.rows].map((row, r) => (
                    <View key={r} style={[s.row, { flexDirection: dir }, r === 0 && { backgroundColor: colors.surface }]}>
                      {row.map((cell, c) => (
                        <View key={c} style={s.cell}>
                          <AppText urdu={urdu} style={[{ fontSize: 15 }, r === 0 && { fontWeight: '700' }]}>
                            <Inlines items={cell} urdu={urdu} />
                          </AppText>
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
            );
          case 'rule':
            return <View key={i} style={{ height: 1, backgroundColor: colors.line, marginVertical: space.xs }} />;
          default:
            return null;
        }
      })}
    </View>
  );
});

const s = StyleSheet.create({
  table: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, overflow: 'hidden', minWidth: '100%' },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  cell: { flex: 1, minWidth: 96, paddingHorizontal: space.sm, paddingVertical: space.sm },
});
