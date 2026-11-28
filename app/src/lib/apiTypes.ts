/** Shapes shared by the app and the Gohar AI API. */
export interface Label {
  en: string;
  ur: string;
}
export interface CatalogBook {
  id: string;
  syllabus: Label;
  title: Label;
  language: string;
}
export interface CatalogSubject {
  id: string;
  label: Label;
  icon: string;
  books: CatalogBook[];
}
export interface CatalogClass {
  id: string;
  label: Label;
  subjects: CatalogSubject[];
}
export interface Catalog {
  classes: CatalogClass[];
}

export type DocKind = 'worksheet' | 'test' | 'lesson_plan';
export interface DocItem {
  text: string;
  answer?: string;
  options?: string[];
  marks?: number;
}
export interface DocBody {
  kind: DocKind;
  title: string;
  subtitle: string;
  lang: 'en' | 'ur';
  totalMarks?: number;
  sections: { heading: string; instructions?: string; items: DocItem[] }[];
}

export class ApiError extends Error {
  constructor(
    public kind: 'offline' | 'server' | 'http',
    public status: number,
    public code: string,
    message: string,
    public body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}


export interface ChatHandlers {
  onMeta(source: string, lang: string): void;
  onDelta(text: string): void;
  onReplace(text: string): void;
  onSuggest(items: string[]): void;
  onDone(source: string, answerRef: number | null): void;
}
