import { describe, expect, it } from 'vitest';
import { lookupWord, type DictionaryShard } from '../src/shared/dictionary';

const files = import.meta.glob<DictionaryShard>('../public/dict/*.json', {
  eager: true,
  import: 'default',
});
const load = async (letter: string) => files[`../public/dict/${letter}.json`] ?? {};

describe('bundled dictionary', () => {
  it('has a file for every letter', () => {
    expect(Object.keys(files)).toHaveLength(26);
  });

  it('only points aliases at existing words', async () => {
    const dangling: string[] = [];
    for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
      for (const [word, value] of Object.entries(await load(letter))) {
        if (typeof value === 'string' && !(await lookupWord(word, load))) dangling.push(word);
      }
    }
    expect(dangling).toEqual([]);
  });

  it.each([
    ['kick off', 'kick off', 'Bắt đầu'],
    ['Kicked off', 'kick off', 'Bắt đầu'],
    ['kicking it off', 'kick off', 'Bắt đầu'],
    ['to kick off', 'kick off', 'Bắt đầu'],
    ['went on', 'go on', 'Tiếp tục'],
    ['gave it up', 'give up', 'Từ bỏ'],
    ['grow up', 'grow up', 'Lớn lên'],
    ['credit cards', 'credit card', 'Thẻ tín dụng'],
    ['Climate Change', 'climate change', 'Biến đổi khí hậu'],
    ['the deadline', 'deadline', ''],
    ['well known', 'well-known', ''],
    ['the Polish', 'Polish', 'Ba Lan'],
    ['Mondays', 'Monday', 'thứ hai'],
    ["America's", 'America', 'Mỹ'],
  ])('explains the phrase %s', async (phrase, base, meaning) => {
    const entry = (await lookupWord(phrase, load))?.entry;
    expect(entry?.word).toBe(base);
    expect(entry?.meanings[0]?.senses.join(' ')).toContain(meaning);
  });

  it('pronounces the pronoun "us" and the country "US" differently', async () => {
    expect((await lookupWord('us', load))?.entry.ipaUs).toBe('ʌs');
    expect((await lookupWord('US Virgin Islands', load))?.entry.ipaUs).toMatch(/^ˌjuˈɛs /);
  });

  it('does not invent phrases', async () => {
    expect(await lookupWord('purple quarterly report', load)).toBeNull();
    expect(await lookupWord('con dao', load)).toBeNull();
  });

  it.each([
    ['could', 'could', 'Có thể'],
    ['said', 'say', 'Nói'],
    ['children', 'child', 'Đứa bé'],
    ['new', 'new', 'Mới'],
    ['including', 'including', 'kể cả'],
    ['although', 'although', 'mặc dù'],
    ['improve', 'improve', 'cải thiện'],
  ])('explains %s', async (word, base, meaning) => {
    const entry = (await lookupWord(word, load))?.entry;
    expect(entry?.word).toBe(base);
    expect(entry?.meanings[0]?.senses.join(' ')).toContain(meaning);
    expect(entry?.ipaUs).toBeTruthy();
    expect(entry?.examples.length).toBeGreaterThanOrEqual(2);
  });
});
