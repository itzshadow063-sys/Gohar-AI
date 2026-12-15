import { router, useLocalSearchParams } from 'expo-router';
import { ChoiceGrid, ChoiceSkeleton } from '../components/ChoiceGrid';
import { ChooseShell } from '../components/Shell';
import { StateMessage } from '../components/ui';
import { openChat } from '../lib/nav';
import { useStore } from '../lib/store';
import { bookCover } from '../lib/covers';
import { subjectIcon, subjectTone } from '../lib/tones';

/** Only shown when a class and subject has more than one book (different syllabus). */
export default function ChooseSyllabus() {
  const params = useLocalSearchParams<{ class: string; subject: string }>();
  const { t, lang, catalog, update } = useStore();
  const cls = catalog?.classes.find((c) => c.id === params.class);
  const subject = cls?.subjects.find((x) => x.id === params.subject);

  if (!catalog) {
    return (
      <ChooseShell title={t.chooseBook} back>
        <ChoiceSkeleton count={2} />
      </ChooseShell>
    );
  }
  if (!cls || !subject) {
    return (
      <ChooseShell title={t.chooseBook} back>
        <StateMessage icon="school-outline" title={t.chooseClass} action={t.chooseOther} onAction={() => router.replace('/class')} />
      </ChooseShell>
    );
  }
  return (
    <ChooseShell title={t.chooseBook} hint={`${cls.label[lang]} · ${subject.label[lang]} — ${t.chooseBookHint}`} back testID="screen-syllabus">
      <ChoiceGrid
        testIDPrefix="book"
        items={subject.books.map((b) => ({ id: b.id, label: b.syllabus[lang] || b.title[lang], sub: b.title[lang], icon: subjectIcon(subject.icon), tone: subjectTone(subject.id), cover: bookCover(b.id) }))}
        onPick={(id) => {
          update({ bookId: id, classId: cls.id, subjectId: subject.id });
          openChat();
        }}
      />
    </ChooseShell>
  );
}
