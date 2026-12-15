import { router, useLocalSearchParams } from 'expo-router';
import { ChoiceGrid, ChoiceSkeleton } from '../components/ChoiceGrid';
import { ChooseShell } from '../components/Shell';
import { StateMessage } from '../components/ui';
import { openChat } from '../lib/nav';
import { bookCover } from '../lib/covers';
import { subjectIcon, subjectTone } from '../lib/tones';
import { useStore } from '../lib/store';

export default function ChooseSubject() {
  const { class: classId } = useLocalSearchParams<{ class: string }>();
  const { t, lang, catalog, catalogState, update, reloadCatalog } = useStore();
  const cls = catalog?.classes.find((c) => c.id === classId);

  if (!catalog) {
    return (
      <ChooseShell title={t.chooseSubject} back>
        {catalogState === 'error' ? <StateMessage icon="cloud-offline-outline" title={t.catalogError} action={t.retry} onAction={reloadCatalog} /> : <ChoiceSkeleton />}
      </ChooseShell>
    );
  }
  if (!cls) {
    return (
      <ChooseShell title={t.chooseSubject} back>
        <StateMessage icon="school-outline" title={t.chooseClass} action={t.chooseOther} onAction={() => router.replace('/class')} />
      </ChooseShell>
    );
  }

  const pick = (subjectId: string) => {
    const subject = cls.subjects.find((x) => x.id === subjectId);
    if (!subject) return;
    if (subject.books.length > 1) {
      router.push({ pathname: '/syllabus', params: { class: cls.id, subject: subject.id } });
      return;
    }
    const book = subject.books[0];
    if (!book) return;
    update({ bookId: book.id, classId: cls.id, subjectId: subject.id });
    openChat();
  };

  return (
    <ChooseShell title={t.chooseSubject} hint={cls.label[lang]} back testID="screen-subject">
      <ChoiceGrid testIDPrefix="subject" items={cls.subjects.map((x) => ({ id: x.id, label: x.label[lang], icon: subjectIcon(x.icon), tone: subjectTone(x.id), cover: x.books.length === 1 ? bookCover(x.books[0]?.id) : undefined }))} onPick={pick} />
    </ChooseShell>
  );
}
