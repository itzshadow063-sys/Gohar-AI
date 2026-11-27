import type { Book, Lang } from '../env';

/** Fixed replies. They cost nothing and never call a model. */

function label(book: Book, lang: Lang): string {
  return lang === 'ur' ? book.labelUr : book.labelEn;
}

export const R = {
  offTopic(book: Book, lang: Lang): string {
    const b = label(book, lang);
    if (lang === 'ur') return `میں صرف آپ کی ${b} کی کتاب میں مدد کر سکتا ہوں۔ کسی سبق یا صفحہ نمبر کے بارے میں پوچھیں۔`;
    if (lang === 'roman') return `Main sirf aap ki ${b} ki kitab mein madad kar sakta hoon. Kisi topic ya page number ke baare mein poochein.`;
    return `I can only help with your ${b} book. Ask about a topic or a page number.`;
  },

  notInBook(book: Book, lang: Lang): string {
    const b = label(book, lang);
    if (lang === 'ur') return `یہ آپ کی ${b} کی کتاب میں نہیں ہے۔ کتاب کے کسی سبق کے بارے میں پوچھیں، یا صفحہ اور سوال نمبر لکھیں۔`;
    if (lang === 'roman') return `Yeh aap ki ${b} ki kitab mein nahi hai. Kitab ke kisi topic ke baare mein poochein, ya page aur sawal number likhein.`;
    return `This is not in your ${b} book. Ask about a topic from the book, or type a page and question number.`;
  },

  limitReached(lang: Lang): string {
    if (lang === 'ur') return 'آج کے نئے جوابات کی حد پوری ہو گئی ہے۔ کل دوبارہ پوچھیں۔ صفحہ اور سوال نمبر والے جواب اور پہلے سے محفوظ جوابات اب بھی مل رہے ہیں۔';
    if (lang === 'roman') return 'Aaj ke naye jawabat ki had poori ho gayi hai. Kal dobara poochein. Page aur sawal number wale jawab aur pehle se mehfooz jawab ab bhi mil rahe hain.';
    return "Today's new answers are used up. Please ask again tomorrow. Page and question answers, and answers that are already saved, still work.";
  },

  rateLimited(lang: Lang): string {
    if (lang === 'ur') return 'آپ بہت تیزی سے پیغام بھیج رہے ہیں۔ ایک منٹ رک کر دوبارہ کوشش کریں۔';
    if (lang === 'roman') return 'Aap bohat tezi se message bhej rahe hain. Ek minute ruk kar dobara koshish karein.';
    return "You're sending messages very fast. Please wait a minute and try again.";
  },

  dailyMessages(lang: Lang): string {
    if (lang === 'ur') return 'آج کے پیغامات کی حد پوری ہو گئی ہے۔ کل دوبارہ آئیں۔ صفحہ اور سوال نمبر والے جواب کل پھر ملیں گے۔';
    if (lang === 'roman') return 'Aaj ke messages ki had poori ho gayi hai. Kal dobara aayein.';
    return "You've reached today's message limit. Please come back tomorrow.";
  },

  selfHarm(lang: Lang): string {
    if (lang === 'ur') return 'مجھے بہت افسوس ہے کہ آپ ایسا محسوس کر رہے ہیں۔ براہِ کرم ابھی اپنے والدین، استاد یا کسی ایسے بڑے سے بات کریں جن پر آپ کو بھروسہ ہو۔ اگر آپ خطرے میں ہیں تو 1122 پر کال کریں۔';
    if (lang === 'roman') return 'Mujhe bohat afsos hai ke aap aisa mehsoos kar rahe hain. Baraye meharbani abhi apne walidain, ustad ya kisi aise bare se baat karein jin par aap ko bharosa ho. Agar aap khatre mein hain to 1122 par call karein.';
    return "I'm really sorry you're feeling this way. Please talk right now to a parent, a teacher or another adult you trust. If you are in danger, call 1122.";
  },

  askWhichPage(q: string, lang: Lang): string {
    if (lang === 'ur') return `سوال ${q} کس صفحے پر ہے؟ اس طرح لکھیں: "صفحہ 63 سوال ${q}"۔`;
    if (lang === 'roman') return `Sawal ${q} kis page par hai? Is tarah likhein: "page 63 sawal ${q}".`;
    return `Which page is question ${q} on? Type it like "page 63 question ${q}".`;
  },

  pageNotInBook(page: number, lang: Lang): string {
    if (lang === 'ur') return `صفحہ ${page} آپ کی کتاب میں نہیں ملا۔ براہِ کرم صفحہ نمبر دوبارہ دیکھیں۔`;
    if (lang === 'roman') return `Page ${page} aap ki kitab mein nahi mila. Baraye meharbani page number dobara dekhein.`;
    return `I couldn't find page ${page} in your book. Please check the page number.`;
  },

  questionNotOnPage(page: number, q: string, others: string[], lang: Lang): string {
    const list = others.join(', ');
    if (lang === 'ur')
      return others.length
        ? `صفحہ ${page} پر سوال ${q} نہیں ملا۔ اس صفحے پر یہ سوال ہیں: ${list}۔`
        : `صفحہ ${page} پر کوئی مشقی سوال نہیں ملا۔ آپ اس صفحے کے بارے میں کچھ بھی پوچھ سکتے ہیں۔`;
    if (lang === 'roman')
      return others.length
        ? `Page ${page} par sawal ${q} nahi mila. Is page par yeh sawal hain: ${list}.`
        : `Page ${page} par koi exercise sawal nahi mila. Aap is page ke baare mein kuch bhi pooch sakte hain.`;
    return others.length
      ? `I couldn't find question ${q} on page ${page}. Questions on this page: ${list}.`
      : `I couldn't find exercise questions on page ${page}. You can ask me anything about this page.`;
  },

  questionsOnPage(page: number, nums: string[], chapterTitle: string | null, lang: Lang): string {
    const list = nums.join(', ');
    if (!nums.length) {
      const about = chapterTitle ? (lang === 'ur' ? ` یہ صفحہ "${chapterTitle}" سے ہے۔` : lang === 'roman' ? ` Yeh page "${chapterTitle}" se hai.` : ` It is from "${chapterTitle}".`) : '';
      if (lang === 'ur') return `صفحہ ${page} پر کوئی مشقی سوال نہیں ہے۔${about} اس صفحے کے بارے میں کچھ بھی پوچھیں۔`;
      if (lang === 'roman') return `Page ${page} par koi exercise sawal nahi hai.${about} Is page ke baare mein kuch bhi poochein.`;
      return `Page ${page} has no exercise questions.${about} Ask me anything about this page.`;
    }
    if (lang === 'ur') return `صفحہ ${page} پر یہ سوال ہیں: ${list}۔ کون سا سوال؟`;
    if (lang === 'roman') return `Page ${page} par yeh sawal hain: ${list}. Kaunsa sawal?`;
    return `Page ${page} has questions ${list}. Which one would you like?`;
  },

  questionParts(page: number, q: string, parts: string[], lang: Lang): string {
    const list = parts.join(', ');
    if (lang === 'ur') return `صفحہ ${page} کے سوال ${q} کے حصے ہیں: ${list}۔ کون سا حصہ؟`;
    if (lang === 'roman') return `Page ${page} ke sawal ${q} ke hissay hain: ${list}. Kaunsa hissa?`;
    return `Question ${q} on page ${page} has parts ${list}. Which part?`;
  },

  exerciseHeader(page: number, q: string, lang: Lang): string {
    if (lang === 'ur') return `صفحہ ${page}، سوال ${q}`;
    if (lang === 'roman') return `Page ${page}, Sawal ${q}`;
    return `Page ${page}, Question ${q}`;
  },

  suggestion(page: number, q: string, lang: Lang): string {
    if (lang === 'ur') return `صفحہ ${page} سوال ${q}`;
    if (lang === 'roman') return `Page ${page} sawal ${q}`;
    return `Page ${page} Question ${q}`;
  },

  serverError(lang: Lang): string {
    if (lang === 'ur') return 'کچھ گڑبڑ ہو گئی۔ براہِ کرم دوبارہ کوشش کریں۔';
    if (lang === 'roman') return 'Kuch garbar ho gayi. Baraye meharbani dobara koshish karein.';
    return 'Something went wrong. Please try again.';
  },
};
