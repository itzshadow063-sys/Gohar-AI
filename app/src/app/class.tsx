import { router } from 'expo-router';
import { View } from 'react-native';
import { ChoiceGrid, ChoiceSkeleton } from '../components/ChoiceGrid';
import { Logo } from '../components/Logo';
import { ChooseShell } from '../components/Shell';
import { StateMessage } from '../components/ui';
import { useStore } from '../lib/store';
import { space } from '../lib/theme';

export default function ChooseClass() {
  const { t, lang, catalog, catalogState, reloadCatalog, offline } = useStore();
  const classes = catalog?.classes ?? [];
  return (
    <ChooseShell title={t.chooseClass} testID="screen-class">
      <View style={{ alignItems: 'center', marginVertical: space.md }}>
        <Logo size={44} showName={false} />
      </View>
      {catalogState === 'loading' && !catalog ? <ChoiceSkeleton count={8} /> : null}
      {catalogState === 'error' && !catalog ? (
        <StateMessage
          testID="catalog-error"
          icon={offline ? 'cloud-offline-outline' : 'alert-circle-outline'}
          title={offline ? t.offline : t.catalogError}
          hint={offline ? t.offlineHint : undefined}
          action={t.retry}
          onAction={reloadCatalog}
        />
      ) : null}
      {catalog && classes.length === 0 ? <StateMessage icon="library-outline" title={t.emptyCatalog} action={t.retry} onAction={reloadCatalog} /> : null}
      {classes.length ? (
        <ChoiceGrid
          testIDPrefix="class"
          items={classes.map((c) => ({ id: c.id, label: c.label[lang] }))}
          onPick={(id) => router.push({ pathname: '/subject', params: { class: id } })}
        />
      ) : null}
    </ChooseShell>
  );
}
