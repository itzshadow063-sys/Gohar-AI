import { router } from 'expo-router';
import { ChoiceGrid, ChoiceSkeleton } from '../components/ChoiceGrid';
import { ChooseShell } from '../components/Shell';
import { StateMessage } from '../components/ui';
import { useStore } from '../lib/store';
import { classBadge, classTone } from '../lib/tones';

export default function ChooseClass() {
  const { t, lang, catalog, catalogState, reloadCatalog, offline } = useStore();
  const classes = catalog?.classes ?? [];
  return (
    <ChooseShell title={t.chooseClass} testID="screen-class">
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
          items={classes.map((c) => ({ id: c.id, label: c.label[lang], tone: classTone(c.id), ...classBadge(c.id) }))}
          onPick={(id) => router.push({ pathname: '/subject', params: { class: id } })}
        />
      ) : null}
    </ChooseShell>
  );
}
