import { describe, expect, it } from 'vitest';
import { lastPageInHistory, normalizeQuestionNo, parsePageRef } from '../src/text/pageq';

describe('page / question parser', () => {
  it.each([
    ['page 63 question 2', 63, '2'],
    ['Page 63 Question 2', 63, '2'],
    ['pg 63 q2', 63, '2'],
    ['pg. 63, q. 2', 63, '2'],
    ['p63 q2', 63, '2'],
    ['p 63 q 2', 63, '2'],
    ['page no 63 question no 2', 63, '2'],
    ['page number 63 question number 2', 63, '2'],
    ['page 63 ka sawal 2', 63, '2'],
    ['page 63 ka sawal number 2', 63, '2'],
    ['safha 63 sawal 2', 63, '2'],
    ['q2 page 63', 63, '2'],
    ['question 2 on page 63', 63, '2'],
    ['صفحہ 63 سوال 2', 63, '2'],
    ['صفحہ ۶۳ سوال ۲', 63, '2'],
    ['صفحہ نمبر ۶۳ کا سوال نمبر ۲', 63, '2'],
    ['سوال 2 صفحہ 63', 63, '2'],
    ['page ٦٣ question ٢', 63, '2'],
    ['page 63 question 2(a)', 63, '2a'],
    ['page 63 question 2 (b)', 63, '2b'],
    ['pg 63 q2a', 63, '2a'],
    ['page 63 q 3(ii)', 63, '3ii'],
    ['صفحہ 63 سوال 2 (الف)', 63, '2a'],
    ['page 120 question 10', 120, '10'],
  ])('%s', (msg, page, q) => {
    const r = parsePageRef(msg);
    expect(r?.page).toBe(page);
    expect(r?.question).toBe(q);
  });

  it('bare references', () => {
    expect(parsePageRef('page 63 question 2')?.bare).toBe(true);
    expect(parsePageRef('page 63 question 2 ka answer kya hai')?.bare).toBe(true);
    expect(parsePageRef('pg 63 please')?.bare).toBe(true);
    expect(parsePageRef('explain page 63 in simple words')?.bare).toBe(false);
  });

  it('page only and question only', () => {
    expect(parsePageRef('page 63')).toMatchObject({ page: 63, bare: true });
    expect(parsePageRef('page 63')?.question).toBeUndefined();
    expect(parsePageRef('question 4')).toMatchObject({ question: '4' });
    expect(parsePageRef('question 4')?.page).toBeUndefined();
    expect(parsePageRef('chapter 3 question 4')).toMatchObject({ chapter: 3, question: '4' });
  });

  it.each(['what is photosynthesis', 'help me with my map 5', 'if p = 5 find q', 'what is 5 + 3', 'kya hai photosynthesis', 'the question is hard'])(
    'no reference: %s',
    (msg) => {
      expect(parsePageRef(msg)).toBeNull();
    },
  );

  it('does not read words as parts', () => {
    expect(parsePageRef('page 63 question 2 in detail')?.question).toBe('2');
    expect(parsePageRef('page 63 question 2 answer')?.question).toBe('2');
  });

  it('normalises question numbers', () => {
    expect(normalizeQuestionNo('02')).toBe('2');
    expect(normalizeQuestionNo('2', 'B')).toBe('2b');
    expect(normalizeQuestionNo('2', 'ب')).toBe('2b');
  });

  it('finds the last page in the chat', () => {
    expect(lastPageInHistory([{ text: 'page 40 question 1' }, { text: 'answer' }, { text: 'page 63' }])).toBe(63);
    expect(lastPageInHistory([{ text: 'hello' }])).toBeUndefined();
  });
});
