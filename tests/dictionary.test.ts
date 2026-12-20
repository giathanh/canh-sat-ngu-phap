import { describe, expect, it, vi } from 'vitest';
import {
  getBaseCandidates,
  lookupWord,
  normalizeTerm,
  normalizeWord,
  type DictionaryShard,
} from '../src/shared/dictionary';

const noun = (sense: string) => ({ m: [['Danh từ', [sense]]] as [string, string[]][] });

const SHARDS: Record<string, DictionaryShard> = {
  a: { America: noun('Châu Mỹ') },
  b: { blog: noun('Nhật ký mạng'), big: { m: [['Tính từ', ['To, lớn']]] } },
  c: { child: noun('Đứa trẻ'), children: 'child', loop: 'loop' },
  g: { go: { u: 'ɡoʊ', m: [['Nội động từ', ['Đi']]], x: [['Go home.', 'Về nhà đi.'], ['Go!']] } },
  h: { hop: noun('Bước nhảy'), hope: noun('Hy vọng') },
  p: { Polish: noun('Tiếng Ba Lan'), polish: noun('Nước bóng') },
  s: { study: noun('Sự học') },
  w: { went: 'go' },
};
const load = vi.fn(async (letter: string) => SHARDS[letter] ?? {});
const baseOf = async (word: string) => (await lookupWord(word, load))?.entry.word;

describe('normalizeWord', () => {
  it.each([
    [' word, ', 'word'],
    ['“quoted”', 'quoted'],
    ['don’t', "don't"],
    ['well-known', 'well-known'],
    ['I', 'I'],
    ['two words', null],
    ['b', null],
    ['2026', null],
    ['covid19', null],
    ['đường', null],
    ['trường', null],
    ['useState', null],
    ['', null],
  ])('turns %j into %j', (raw, expected) => {
    expect(normalizeWord(raw)).toBe(expected);
  });
});

describe('normalizeTerm', () => {
  it.each([
    ['word', 'word'],
    [' “kick  off”, ', 'kick off'],
    ['a lot of', 'a lot of'],
    ['don’t give up', "don't give up"],
    ['food, water', null],
    ['call useState here', null],
    ['room 101', null],
    ['con tôi', null],
    ['one two three four five six', null],
  ])('turns %j into %j', (raw, expected) => {
    expect(normalizeTerm(raw)).toBe(expected);
  });
});

describe('lookupWord', () => {
  it('unpacks an entry', async () => {
    expect(await lookupWord('go', load)).toEqual({
      entry: {
        word: 'go',
        ipaUs: 'ɡoʊ',
        ipaUk: undefined,
        meanings: [{ pos: 'Nội động từ', senses: ['Đi'] }],
        examples: [{ en: 'Go home.', vi: 'Về nhà đi.' }, { en: 'Go!' }],
      },
    });
  });

  it('follows irregular forms and reports the selected word', async () => {
    const result = await lookupWord('Went', load);
    expect(result?.entry.word).toBe('go');
    expect(result?.inflectedFrom).toBe('went');
  });

  it.each([
    ['studies', 'study'],
    ['studied', 'study'],
    ['hoping', 'hope'],
    ['hopping', 'hop'],
    ['bigger', 'big'],
    ["child's", 'child'],
    ['GO', 'go'],
    ['america', 'America'],
  ])('finds the base of %s', async (word, base) => {
    expect(await baseOf(word)).toBe(base);
  });

  it('prefers the exact capitalization', async () => {
    expect(await baseOf('Polish')).toBe('Polish');
    expect(await baseOf('polish')).toBe('polish');
  });

  it('does not treat agent nouns as comparatives', async () => {
    expect(await lookupWord('blogger', load)).toBeNull();
  });

  it('returns null for unknown words, object keys and alias cycles', async () => {
    expect(await lookupWord('zzz', load)).toBeNull();
    expect(await lookupWord('constructor', load)).toBeNull();
    expect(await lookupWord('loop', load)).toBeNull();
  });

  it('lists the likelier base first', () => {
    expect(getBaseCandidates('hoping')[0]?.word).toBe('hope');
    expect(getBaseCandidates('walking')[0]?.word).toBe('walk');
  });
});
