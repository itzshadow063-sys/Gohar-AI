import type { Lang } from '../env';

const URDU_DIGITS = /[۰-۹]/g; // ۰-۹
const ARABIC_DIGITS = /[٠-٩]/g; // ٠-٩

/** Turns Urdu and Arabic digits into 0-9. */
export function toAsciiDigits(s: string): string {
  return s
    .replace(URDU_DIGITS, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660));
}

/** Unifies Arabic/Urdu letter variants and removes diacritics and tatweel. */
export function unifyUrdu(s: string): string {
  return s
    .replace(/ي/g, 'ی') // ي -> ی
    .replace(/ى/g, 'ی') // ى -> ی
    .replace(/ك/g, 'ک') // ك -> ک
    .replace(/ه/g, 'ہ') // ه -> ہ
    .replace(/[ً-ٰٟۖ-ۭ]/g, '') // harakat
    .replace(/ـ/g, ''); // tatweel
}

/**
 * Light normalisation: keeps punctuation (used by the page/question parser).
 */
export function normalizeLight(s: string): string {
  return unifyUrdu(toAsciiDigits(s.normalize('NFKC')))
    .toLowerCase()
    .replace(/[​-‏‪-‮⁦-⁩]/g, '') // zero-width + bidi marks
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Full normalisation for matching: lowercase, plain digits, no punctuation,
 * no emoji, single spaces, and long letter repeats shortened ("hellooo" -> "hello").
 */
export function normalize(s: string): string {
  return normalizeLight(s)
    .replace(/[^\p{L}\p{N}\s.]/gu, ' ') // keep letters, numbers, dots (decimals)
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ') // dots only inside numbers
    .replace(/([a-z])\1{2,}/g, '$1') // 3+ repeats -> 1
    .replace(/\s+/g, ' ')
    .trim();
}

export function words(norm: string): string[] {
  return norm.length ? norm.split(' ') : [];
}

const URDU_LETTER = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/g;
const LATIN_LETTER = /[a-z]/gi;

/** Roman Urdu words that are not normal English words. */
const ROMAN_STRONG = new Set([
  'hai', 'hain', 'kya', 'kia', 'kyun', 'kyon', 'kyu', 'kaise', 'kese', 'kaisay', 'kaisa', 'mein', 'mujhe', 'muje',
  'batao', 'bataen', 'batayen', 'batain', 'batayein', 'samjhao', 'samjhaen', 'samjha', 'samjhayein', 'sawal', 'sawaal', 'swal',
  'jawab', 'jwab', 'kitab', 'kitaab', 'safha', 'safa', 'sabaq', 'matlab', 'kaun', 'kon', 'kahan', 'kab', 'aur', 'nahi', 'nahin',
  'tha', 'thi', 'thay', 'hota', 'hoti', 'hotay', 'hote', 'karo', 'karein', 'karen', 'karna', 'kijiye', 'chahiye', 'apna', 'apni', 'yeh',
  'woh', 'liye', 'lie', 'tarah', 'kitne', 'kitna', 'kitni', 'likho', 'likhein', 'likhen', 'banao', 'banayein', 'tasveer', 'tasvir',
  'mazeed', 'zara', 'bhi', 'sirf', 'jaise', 'jese', 'ka', 'ki', 'ke', 'ko', 'se', 'wala', 'wali', 'walay', 'raha', 'rahi',
  'gaya', 'gayi', 'hua', 'hui', 'hue', 'diya', 'dein', 'den', 'mera', 'meri', 'tum', 'aap', 'ap', 'hum', 'unhon', 'inhon',
  'tafseel', 'mukhtasar', 'asaan', 'aasan', 'taleem', 'ilm', 'masla', 'hal', 'farq', 'darmiyan', 'wajah',
]);

/** Language the student wrote in, or null when the message has no words (only numbers). */
export function detectLang(text: string): Lang | null {
  const light = normalizeLight(text);
  const urdu = (light.match(URDU_LETTER) ?? []).length;
  const latin = (light.match(LATIN_LETTER) ?? []).length;
  if (urdu === 0 && latin === 0) return null;
  if (urdu >= latin) return 'ur';
  const w = words(normalize(text)).filter((x) => /[a-z]/.test(x));
  let strong = 0;
  for (const x of w) if (ROMAN_STRONG.has(x)) strong++;
  if (strong >= 2 || (strong >= 1 && w.length <= 4)) return 'roman';
  return 'en';
}

/**
 * The language the student asks the answer to be in, if they say so:
 * "Roman Urdu mein samjhao", "explain in Urdu", "translate into English", "اردو میں بتائیں".
 * "with Urdu translation" is left to the model (it writes both languages).
 */
export function requestedLang(text: string): Lang | null {
  const t = normalizeLight(text);
  if (/roman\s*urdu|\broman (mein|mai|me|ma|main)\b|\bin roman\b/.test(t)) return 'roman';
  if (/\b(in|into|to)\s+urdu\b|\burdu\s+(mein|mai|me|ma|main|zuban|zaban)\b|اردو (میں|زبان)/.test(t)) return 'ur';
  if (/\b(in|into|to)\s+english\b|\benglish\s+(mein|mai|me|ma|main)\b|انگریزی (میں|زبان)/.test(t)) return 'en';
  return null;
}

/** Rough token count, used only to reserve money before a call. Errs high. */
export function estimateTokens(text: string): number {
  const urdu = (text.match(URDU_LETTER) ?? []).length;
  const other = text.length - urdu;
  return Math.ceil(urdu / 1.5 + other / 3) + 4;
}
