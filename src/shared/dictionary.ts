export interface DictionaryMeaning {
  /** Vietnamese part-of-speech label, e.g. "Danh từ". */
  pos: string;
  senses: string[];
}

export interface DictionaryExample {
  en: string;
  /** Missing when the sentence has no human translation. */
  vi?: string;
}

export interface DictionaryEntry {
  word: string;
  ipaUs?: string;
  ipaUk?: string;
  meanings: DictionaryMeaning[];
  examples: DictionaryExample[];
}

export interface DictionaryResult {
  entry: DictionaryEntry;
  /** The looked-up word when it is an inflected form of `entry.word`. */
  inflectedFrom?: string;
}

/**
 * Compact on-disk entry: `u`/`k` US/UK IPA, `m` [part of speech, senses][], `x` [en, vi?][].
 * A plain string points at the base word ("went" -> "go").
 */
export interface PackedEntry {
  u?: string;
  k?: string;
  m: [string, string[]][];
  x?: ([string] | [string, string])[];
}

export type DictionaryShard = Record<string, PackedEntry | string>;

/** Loads the shard holding every word that starts with the given letter (a-z). */
export type ShardLoader = (letter: string) => Promise<DictionaryShard>;

const MAX_WORD_LENGTH = 40;
const MAX_PHRASE_WORDS = 5;
/** "pick it up" is "pick up". */
const PHRASE_OBJECT = /^(\S+) (?:it|them|him|her|me|you|us|this|that) (\S+)$/;
const ADJECTIVE_OR_ADVERB = /^(?:Tính từ|Phó từ)/;

export function isPhrase(term: string): boolean {
  return term.includes(' ');
}

/** The English word or short phrase in a selection, or null when it is anything else. */
export function normalizeTerm(raw: string): string | null {
  const words = raw.trim().split(/\s+/);
  if (words.length > MAX_PHRASE_WORDS) return null;
  if (words.length === 1) return normalizeWord(raw);
  // Only the outer punctuation goes: "food, water" is not a phrase
  const term = words
    .join(' ')
    .replace(/’/g, "'")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const parts = term.split(' ');
  if (parts.length === 1) return normalizeWord(term);
  const isValid = parts.every((part) => /^[A-Za-z]$/.test(part) || normalizeWord(part) === part);
  return isValid ? term : null;
}

/** The single English word in a selection, or null when it is anything else. */
export function normalizeWord(raw: string): string | null {
  const word = raw
    .trim()
    .replace(/’/g, "'")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (word.length < 2 && word !== 'I' && word.toLowerCase() !== 'a') return null;
  if (word.length > MAX_WORD_LENGTH) return null;
  if (!/^[A-Za-z]+(?:['-][A-Za-z]+)*$/.test(word)) return null;
  // Identifiers such as "useState" are code, not vocabulary
  if (/[a-z][A-Z]/.test(word)) return null;
  return word;
}

interface BaseCandidate {
  word: string;
  /** "-er"/"-est" also build nouns ("blogger"), so the base has to be an adjective. */
  comparative?: boolean;
}

/** Possible base words of a regular inflection, most likely first. */
export function getBaseCandidates(word: string): BaseCandidate[] {
  const candidates: BaseCandidate[] = [];
  const strip = (count: number) => word.slice(0, -count);

  const contraction = /^(.+)'(?:s|re|ve|ll|d|m)$/.exec(word);
  if (contraction?.[1]) candidates.push({ word: contraction[1] });

  if (word.endsWith('ies') && word.length > 4) candidates.push({ word: `${strip(3)}y` });
  if (word.endsWith('ves')) {
    candidates.push({ word: strip(1) }, { word: `${strip(3)}f` }, { word: `${strip(3)}fe` });
  } else if (word.endsWith('s') && !word.endsWith('ss')) {
    candidates.push({ word: strip(1) });
    if (word.endsWith('es')) candidates.push({ word: strip(2) });
  }

  const addStem = (stem: string, comparative?: boolean) => {
    if (stem.length < 2) return;
    const withE = { word: `${stem}e`, comparative };
    const plain = { word: stem, comparative };
    // "hoping" comes from "hope": "hop" would have doubled its consonant
    const droppedE = /(?:^|[^aeiou])[aeiou][^aeiouwxy]$/.test(stem);
    candidates.push(...(droppedE ? [withE, plain] : [plain, withE]));
    if (/([^aeiou])\1$/.test(stem)) candidates.push({ word: stem.slice(0, -1), comparative });
    if (stem.endsWith('i')) candidates.push({ word: `${stem.slice(0, -1)}y`, comparative });
  };
  if (word.endsWith('ing')) addStem(strip(3));
  if (word.endsWith('ed')) addStem(strip(2));
  if (word.endsWith('er')) addStem(strip(2), true);
  if (word.endsWith('est')) addStem(strip(3), true);

  return candidates;
}

/** "christmas tree" -> "christmas tree", "Christmas tree", "Christmas Tree". */
function getCasings(lower: string): string[] {
  const capitalized = lower.charAt(0).toUpperCase() + lower.slice(1);
  const titleCase = lower.replace(/(?<![^ ])[a-z]/g, (letter) => letter.toUpperCase());
  return [lower, capitalized, titleCase];
}

/** Dictionary keys to try for a lowercase base of the selected word, most likely first. */
function getBaseCasings(word: string, base: string): Set<string> {
  const lower = word.toLowerCase();
  // Names only take "-s" and "'s": "Mondays", "America's"
  if (!lower.endsWith('s')) return new Set([base]);
  let shared = 0;
  while (shared < base.length && base[shared] === lower[shared]) shared++;
  const asSelected = word.slice(0, shared) + base.slice(shared);
  // "China's" is about the country, but "Jobs" is mostly just a sentence that starts with "jobs".
  // "He's" is a plain pronoun; the dictionary's "He" is God.
  return new Set(
    lower.endsWith("'s") && lower !== "he's"
      ? [asSelected, ...getCasings(base)]
      : [base, asSelected, ...getCasings(base)],
  );
}

/** "kicked off" -> "kick off", "kicking it off" -> "kick off", "well known" -> "well-known". */
function getPhraseVariants(phrase: string): string[] {
  const variants: string[] = [];
  const withoutObject = phrase.replace(PHRASE_OBJECT, '$1 $2');
  if (withoutObject !== phrase) variants.push(withoutObject);
  for (const form of new Set([phrase, withoutObject])) {
    const [first = '', ...rest] = form.split(' ');
    for (const base of getBaseCandidates(first)) {
      if (!base.comparative) variants.push([base.word, ...rest].join(' '));
    }
  }
  variants.push(phrase.replaceAll(' ', '-'));
  return variants;
}

function unpack(word: string, packed: PackedEntry): DictionaryEntry {
  return {
    word,
    ipaUs: packed.u,
    ipaUk: packed.k,
    meanings: packed.m.map(([pos, senses]) => ({ pos, senses })),
    examples: (packed.x ?? []).map(([en, vi]) => (vi ? { en, vi } : { en })),
  };
}

export async function lookupWord(
  word: string,
  loadShard: ShardLoader,
): Promise<DictionaryResult | null> {
  const find = async (key: string): Promise<DictionaryEntry | null> => {
    let current = key;
    // Aliases may chain ("colours" -> "colour" -> "color"); the bound stops cycles
    for (let hop = 0; hop < 4; hop++) {
      const letter = current.charAt(0).toLowerCase();
      if (!/^[a-z]$/.test(letter)) return null;
      const shard = await loadShard(letter);
      // hasOwn: "constructor" is a real word
      const packed = Object.hasOwn(shard, current) ? shard[current] : undefined;
      if (packed === undefined) return null;
      if (typeof packed !== 'string') return unpack(current, packed);
      current = packed;
    }
    return null;
  };

  const lower = word.toLowerCase();
  for (const key of new Set([word, ...getCasings(lower), word.toUpperCase()])) {
    const entry = await find(key);
    if (!entry) continue;
    const isSameWord = entry.word.toLowerCase() === lower;
    return isSameWord ? { entry } : { entry, inflectedFrom: lower };
  }

  for (const candidate of getBaseCandidates(lower)) {
    for (const key of getBaseCasings(word, candidate.word)) {
      const entry = await find(key);
      if (!entry) continue;
      if (
        candidate.comparative &&
        !entry.meanings.some((m) => ADJECTIVE_OR_ADVERB.test(m.pos))
      ) {
        continue;
      }
      // "Mondays" keeps its capital; "Studies" at the start of a sentence does not need it
      const isProper = entry.word !== entry.word.toLowerCase();
      return { entry, inflectedFrom: isProper ? word : lower };
    }
  }

  if (!isPhrase(lower)) return null;
  for (const variant of getPhraseVariants(lower)) {
    const entry = await find(variant);
    if (entry) return { entry, inflectedFrom: lower };
  }
  // "the deadline", "to kick off"; the capital stays, "the Polish" are not "polish"
  const withoutLead = word.replace(/^(?:the|an?|to) /i, '');
  return withoutLead === word ? null : lookupWord(withoutLead, loadShard);
}
