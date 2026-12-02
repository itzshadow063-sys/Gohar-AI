import type { IconName } from '../components/ui';

/**
 * Colours for the class and subject cards: a light tint for the card and a deep colour
 * for its icon tile (white icon on it). Every deep colour has at least 4.5:1 contrast
 * with white, so the icons and numbers stay readable.
 */
export interface Tone {
  fg: string;
  bg: string;
}

const T = {
  green: { fg: '#0E7C66', bg: '#E8F5F0' },
  blue: { fg: '#1D4ED8', bg: '#EDF3FF' },
  purple: { fg: '#6D28D9', bg: '#F3EEFF' },
  orange: { fg: '#C2410C', bg: '#FFF2E8' },
  amber: { fg: '#B45309', bg: '#FFF6E2' },
  rose: { fg: '#BE123C', bg: '#FFEEF2' },
  sky: { fg: '#0369A1', bg: '#E8F5FC' },
  teal: { fg: '#0F766E', bg: '#E6F6F4' },
  indigo: { fg: '#4338CA', bg: '#EFF0FF' },
  pink: { fg: '#BE185D', bg: '#FDEDF4' },
  lime: { fg: '#3F6212', bg: '#F1F8E6' },
  brown: { fg: '#92400E', bg: '#FBF1E7' },
  fuchsia: { fg: '#A21CAF', bg: '#FBEEFC' },
  slate: { fg: '#475569', bg: '#F1F5F9' },
} satisfies Record<string, Tone>;

/** Chosen so the subjects usually taught together (class 5, class 9) never share a colour. */
const SUBJECT_TONES: Record<string, Tone> = {
  english: T.blue,
  urdu: T.rose,
  math: T.orange,
  science: T.purple,
  general_science: T.purple,
  social_studies: T.sky,
  islamiat: T.green,
  ethics: T.slate,
  computer: T.indigo,
  general_knowledge: T.amber,
  pak_studies: T.brown,
  history: T.brown,
  geography: T.teal,
  physics: T.sky,
  chemistry: T.fuchsia,
  biology: T.lime,
  art: T.pink,
};

/** Filled icons look better on the solid tile than outlines. Keys come from the subjects table. */
const SUBJECT_ICONS: Record<string, IconName> = {
  text: 'text',
  pen: 'create',
  calculator: 'calculator',
  flask: 'flask',
  globe: 'earth',
  moon: 'moon',
  heart: 'heart',
  laptop: 'laptop',
  bulb: 'bulb',
  flag: 'flag',
  time: 'time',
  map: 'map',
  magnet: 'magnet',
  beaker: 'beaker',
  leaf: 'leaf',
  brush: 'brush',
  book: 'book',
};

const OTHER_TONES: Tone[] = [T.blue, T.orange, T.purple, T.teal, T.rose, T.indigo];

/** A subject's colour: fixed for known subjects, otherwise picked from its id (always the same). */
export function subjectTone(id: string): Tone {
  const known = SUBJECT_TONES[id];
  if (known) return known;
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return OTHER_TONES[h % OTHER_TONES.length]!;
}

export function subjectIcon(key: string): IconName {
  return SUBJECT_ICONS[key] ?? 'book';
}

/** Classes are coloured by school stage, so the list reads early years → primary → middle → secondary. */
export function classTone(id: string): Tone {
  const n = Number(id);
  if (!Number.isFinite(n)) return T.amber; // playgroup, nursery, KG, prep
  if (n <= 5) return T.green;
  if (n <= 8) return T.blue;
  if (n <= 10) return T.purple;
  return T.rose;
}

const EARLY_ICONS: Record<string, IconName> = { playgroup: 'happy', nursery: 'balloon', kg: 'shapes', prep: 'pencil' };

/** The tile on a class card: the class number, or an icon for the early years. */
export function classBadge(id: string): { badge?: string; icon?: IconName } {
  if (/^\d+$/.test(id)) return { badge: id };
  return { icon: EARLY_ICONS[id] ?? 'school' };
}
