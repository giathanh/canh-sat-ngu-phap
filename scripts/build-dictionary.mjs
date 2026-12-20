/**
 * Builds the bundled English-Vietnamese dictionary in public/dict/.
 * The output is committed, so this only has to run again to refresh the data:
 *
 *   npm run build:dict -- <download-dir>
 *
 * Missing source files are downloaded (~140 MB). Needs Node 22.18+ and `bzcat`.
 * Sources and licences are listed in public/dict/NOTICE.txt.
 */
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { getBaseCandidates } from '../src/shared/dictionary.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'public/dict');
const cacheDir = process.argv[2];
if (!cacheDir) {
  console.error('Usage: npm run build:dict -- <download-dir>');
  process.exit(1);
}

const SOURCES = {
  'wiktionary.jsonl':
    'https://kaikki.org/viwiktionary/Ti%E1%BA%BFng%20Anh/kaikki.org-dictionary-Ti%E1%BA%BFngAnh.jsonl',
  'ipa_us.txt':
    'https://raw.githubusercontent.com/open-dict-data/ipa-dict/master/data/en_US.txt',
  'eng_sentences.tsv.bz2':
    'https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences.tsv.bz2',
  'vie_sentences.tsv.bz2':
    'https://downloads.tatoeba.org/exports/per_language/vie/vie_sentences.tsv.bz2',
  'vie-eng_links.tsv.bz2':
    'https://downloads.tatoeba.org/exports/per_language/vie/vie-eng_links.tsv.bz2',
};

const MAX_SENSES = 8;
const MAX_EXAMPLES = 3;
/** Untranslated sentences only fill in until a word has this many examples. */
const MIN_EXAMPLES = 2;

/** One to five words: "run", "well-known", "as soon as possible". */
const TERM = /^[A-Za-z]+(?:['-][A-Za-z]+)*(?: [A-Za-z]+(?:['-][A-Za-z]+)*){0,4}$/;
const isPhrase = (term) => term.includes(' ');
const SKIPPED_POS = new Set(['prefix', 'suffix', 'character', 'proverb']);

// Example sentences are picked automatically, so keep crude or violent ones out
const BLOCKED =
  /\b(?:fuck\w*|shit\w*|bitch\w*|cunt\w*|dick|cock|pussy|whore\w*|slut\w*|nigg\w*|fag\w*|rap(?:e|ed|es|ing|ist|ists)|sex\w*|porn\w*|penis\w*|vagina\w*|masturbat\w*|orgasm\w*|naked|nude|boobs?|tits?|breasts?|ass|asshole\w*|bastard\w*|kill\w*|murder\w*|suicid\w*|hitler|nazi\w*|jews?|terroris\w*|retard\w*)\b/i;

async function download(name) {
  const file = path.join(cacheDir, name);
  if (!existsSync(file)) {
    console.log(`Downloading ${name}...`);
    const res = await fetch(SOURCES[name]);
    if (!res.ok || !res.body) throw new Error(`${name}: HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(`${file}.part`));
    await rename(`${file}.part`, file);
  }
  return file;
}

async function* readLines(name) {
  const file = path.join(cacheDir, name);
  if (!name.endsWith('.bz2')) {
    yield* createInterface({ input: createReadStream(file), crlfDelay: Infinity });
    return;
  }
  const child = spawn('bzcat', [file], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exit = new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  yield* createInterface({ input: child.stdout, crlfDelay: Infinity });
  const code = await exit;
  if (code !== 0) throw new Error(`bzcat ${name} exited with ${code}`);
}

// --- Pronunciation -------------------------------------------------------

const VOWEL = 'aɪ|aʊ|ɔɪ|oʊ|eɪ|əʊ|[aeiouæɑɒɔəɛɜɪʊʌɝɚ]ː?';
const STRESSED_NUCLEUS = new RegExp(`([ˈˌ](?:(?!${VOWEL})[^ˈˌ])*)(ə|ɝ)`, 'g');

/** Picks the careful pronunciation: CMU also lists /læs/ for "last" and /ˈɡoʊɪn/ for "going". */
function pickUsVariant(raw) {
  const variants = raw.split(',').map((v) => v.trim().replace(/^\/|\/$/g, ''));
  let best = variants[0];
  for (const variant of variants) {
    if (variant.length > best.length || variant === best.replace(/ɪn$/, 'ɪŋ')) best = variant;
  }
  // Everyday American speech has no /j/ in "new" and no /h/ in "what"
  const plain = best.replace(/([tdn])ju/, '$1u');
  return (variants.includes(plain) ? plain : best).replace(/^([ˈˌ]?)hw/, '$1w');
}

/** CMU-based data writes "run" as /ˈɹən/ and "better" as /ˈbɛtɝ/; use the usual /rʌn/, /ˈbɛtɚ/. */
function cleanUsIpa(raw) {
  let ipa = pickUsVariant(raw).replace(/ɫ/g, 'l').replace(/ɹ/g, 'r');
  ipa = ipa.replace(STRESSED_NUCLEUS, (_m, onset, v) => onset + (v === 'ə' ? 'ʌ' : 'ER'));
  ipa = ipa.replace(/ɝ/g, 'ɚ').replace(/ER/g, 'ɝ');
  // "every" is /ˈɛvəri/, "around" is /əˈraʊnd/
  ipa = ipa.replace(new RegExp(`ɚ([ˈˌ]?)(?=${VOWEL})`, 'g'), 'ə$1r');
  return unstressMonosyllable(ipa);
}

function unstressMonosyllable(ipa) {
  const isMonosyllable = (ipa.match(new RegExp(VOWEL, 'g')) ?? []).length === 1;
  return isMonosyllable ? ipa.replace(/[ˈˌ]/g, '') : ipa;
}

function cleanWiktionaryIpa(raw) {
  const ipa = raw.trim().replace(/^[/[]|[/\]]$/g, '').replace(/ɹ/g, 'r').replace(/t͡ʃ/g, 'tʃ').replace(/d͡ʒ/g, 'dʒ');
  // Some pages hold respellings such as "byo͞oʹtĭ-fəl" instead of IPA
  if (!/^[a-zæɑɒɔəɛɜɪʊʌɝɚðθʃʒŋɡɾʔˈˌː.()‿ ̩̯]+$/u.test(ipa)) return undefined;
  return unstressMonosyllable(ipa.replace(STRESSED_NUCLEUS, (m, onset, v) => (v === 'ə' ? `${onset}ʌ` : m)));
}

// --- Wiktionary entries --------------------------------------------------

const FORM_OF =
  /^(?:\([^)]*\)\s*)*(?:xem|(?:động từ|dạng|số nhiều|quá khứ|phân từ|so sánh|viết tắt|hiện tại|từ viết tắt|đồng nghĩa|cách viết)[^:;]*?\bcủa)\s+([A-Za-z][A-Za-z'-]*)\.?$/iu;

function cleanGloss(raw) {
  return raw
    .replace(/\s+/g, ' ')
    // Notes on when a sense was first attested
    .replace(/\s*\[[^\]]*(?:thế k[ỷỉ]|tk\.|chứng thực|TQ)[^\]]*\]/gi, '')
    .replace(/^[\s.,;:]+/, '')
    .replace(/\s*\.\.\.\s*/g, '... ')
    .replace(/\.\.\. \)/g, '...)')
    .replace(/[\s.;,]+$/, (end) => (end.includes('...') ? '...' : ''))
    .trim();
}

const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function cleanExample(raw) {
  return raw.replace(/\s+/g, ' ').replace(/’/g, "'").trim();
}

async function readWiktionary() {
  const entries = new Map();
  for await (const line of readLines('wiktionary.jsonl')) {
    const data = JSON.parse(line);
    if (!TERM.test(data.word) || SKIPPED_POS.has(data.pos) || !data.pos_title) continue;

    const entry = entries.get(data.word) ?? { meanings: new Map(), examples: [], bases: [] };
    const pos = upperFirst(data.pos_title === 'Nghĩa' ? 'Khác' : data.pos_title);
    const senses = entry.meanings.get(pos) ?? [];

    for (const sense of data.senses ?? []) {
      const gloss = cleanGloss(sense.glosses?.join(' ') ?? '');
      if (!gloss) continue;
      const base = FORM_OF.exec(gloss)?.[1];
      if (base && base !== data.word) entry.bases.push(base);
      const text = upperFirst(gloss);
      if (!senses.some((s) => s.text === text)) senses.push({ text, base });
      for (const example of sense.examples ?? []) {
        if (example.text && example.translation) {
          entry.examples.push([cleanExample(example.text), cleanExample(example.translation)]);
        }
      }
    }
    if (senses.length > 0) entry.meanings.set(pos, senses);

    for (const { ipa: raw, tags = [], raw_tags: rawTags = [] } of data.sounds ?? []) {
      const ipa = raw && cleanWiktionaryIpa(raw);
      if (!ipa) continue;
      if (tags.includes('UK') || tags.includes('Received-Pronunciation')) entry.uk ??= ipa;
      else if (tags.includes('US') || tags.includes('General-American') || rawTags.includes('Mỹ')) {
        entry.us ??= ipa;
      }
    }
    if (entry.meanings.size > 0) entries.set(data.word, entry);
  }
  return entries;
}

// --- Build ---------------------------------------------------------------

await mkdir(cacheDir, { recursive: true });
await Promise.all(Object.keys(SOURCES).map(download));

const supplement = JSON.parse(
  await readFile(path.join(ROOT, 'scripts/dictionary-supplement.json'), 'utf8'),
);

const entries = await readWiktionary();
const replaced = Object.keys(supplement.entries).filter((word) => entries.has(word));
console.log('Supplement replaces:', replaced.join(' '));
const originals = new Map(replaced.map((word) => [word, entries.get(word)]));
for (const [word, { meanings, us, uk }] of Object.entries(supplement.entries)) {
  entries.set(word, {
    examples: entries.get(word)?.examples ?? [],
    bases: [],
    us,
    uk,
    meanings: new Map(
      Object.entries(meanings).map(([pos, senses]) => [pos, senses.map((text) => ({ text }))]),
    ),
  });
}

// Wiktionary has few phrasal verbs, so these are written by hand
const handwritten = JSON.parse(
  await readFile(path.join(ROOT, 'scripts/dictionary-phrases.json'), 'utf8'),
);
for (const [pos, phrases] of [
  ['Cụm động từ', handwritten.phrasalVerbs],
  ['Cụm từ', handwritten.phrases],
]) {
  for (const [phrase, senses] of Object.entries(phrases)) {
    entries.set(phrase, {
      examples: entries.get(phrase)?.examples ?? [],
      bases: [],
      meanings: new Map([[pos, senses.map((text) => ({ text }))]]),
    });
  }
}

const usIpa = new Map();
for await (const line of readLines('ipa_us.txt')) {
  const [word, ipa] = line.split('\t');
  if (word && ipa) usIpa.set(word, cleanUsIpa(ipa));
}
// The CMU data lists the stressed forms of "the" and "a", and reads "us" as the country
for (const [word, ipa] of Object.entries(supplement.ipa)) usIpa.set(word, ipa);

/** Words that only point at another word: "went" -> "go". */
const aliases = new Map();
const unknownBases = Object.values(supplement.forms).filter((base) => !entries.has(base));
if (unknownBases.length > 0) throw new Error(`Supplement forms of unknown: ${unknownBases}`);
const forcedForms = new Set(supplement.forcedForms);
const sensesOf = (word) =>
  [entries.get(word), originals.get(word)].flatMap((e) => [...(e?.meanings.values() ?? [])].flat());
/** Many pages of irregular forms repeat the base word: "could" lists every sense of "can". */
function isCopyOf(form, base) {
  const baseTexts = new Set(sensesOf(base).map((s) => s.text.toLowerCase().replace(/\s+,/g, ',')));
  const senses = sensesOf(form);
  const novel = senses.filter(
    ({ text, base: formOf }) =>
      !formOf &&
      !baseTexts.has(text.toLowerCase().replace(/\s+,/g, ',')) &&
      !/quá khứ|phân từ|động tính từ/i.test(text),
  );
  return novel.length < senses.length * 0.4;
}
for (const [form, base] of Object.entries(supplement.forms)) {
  if (!entries.has(form) || forcedForms.has(form) || isCopyOf(form, base)) aliases.set(form, base);
}
for (const [form, base] of Object.entries(handwritten.forms)) aliases.set(form, base);
// "left out" -> "leave out"; regular endings ("kicked off") are handled at lookup time
const irregularForms = Object.entries(supplement.forms).filter(([form]) => !form.includes("'"));
for (const phrase of Object.keys(handwritten.phrasalVerbs)) {
  const [verb, ...rest] = phrase.split(' ');
  for (const [form, base] of irregularForms) {
    const inflected = [form, ...rest].join(' ');
    if (base === verb && !entries.has(inflected)) aliases.set(inflected, phrase);
  }
}
for (const [word, entry] of entries) {
  if (aliases.has(word)) continue;
  const senses = [...entry.meanings.values()].flat();
  const base = entry.bases.find((b) => entries.has(b));
  if (base && senses.every((s) => s.base)) aliases.set(word, base);
}
// Two pages that only refer to each other explain nothing; keep their text instead
for (const word of aliases.keys()) {
  let current = word;
  for (let hop = 0; hop < 4 && aliases.has(current); hop++) current = aliases.get(current);
  if (aliases.has(current)) aliases.delete(word);
}
for (const word of aliases.keys()) entries.delete(word);

const lemmaCache = new Map();
function lemmaOf(token) {
  if (lemmaCache.has(token)) return lemmaCache.get(token);
  let found;
  for (const key of [
    token,
    token.charAt(0).toUpperCase() + token.slice(1),
    ...getBaseCandidates(token).map((c) => c.word),
  ]) {
    let current = key;
    while (aliases.has(current)) current = aliases.get(current);
    if (entries.has(current)) {
      found = current;
      break;
    }
  }
  lemmaCache.set(token, found);
  return found;
}

const tokenize = (text) =>
  text.toLowerCase().replace(/’/g, "'").match(/[a-z]+(?:['-][a-z]+)*/g) ?? [];

/** Phrases by first word, as [lowercase words after it, key in `entries`]. */
const phrasesByFirstWord = new Map();
for (const key of entries.keys()) {
  if (!isPhrase(key)) continue;
  const [first, ...rest] = key.toLowerCase().split(' ');
  const list = phrasesByFirstWord.get(first) ?? [];
  list.push([rest, key]);
  phrasesByFirstWord.set(first, list);
}

function phrasesIn(tokens) {
  const found = new Set();
  tokens.forEach((token, i) => {
    for (const first of new Set([token, lemmaOf(token), supplement.forms[token]])) {
      for (const [rest, key] of phrasesByFirstWord.get(first) ?? []) {
        const matches = rest.every((word, j) => {
          const next = tokens[i + 1 + j];
          return next === word || (j === rest.length - 1 && next === `${word}s`);
        });
        if (matches) found.add(key);
      }
    }
  });
  return found;
}

const vietnamese = new Map();
for await (const line of readLines('vie_sentences.tsv.bz2')) {
  const [id, , text] = line.split('\t');
  vietnamese.set(id, text);
}
const translations = new Map();
for await (const line of readLines('vie-eng_links.tsv.bz2')) {
  const [vieId, engId] = line.split('\t');
  const text = vietnamese.get(vieId);
  if (text && !translations.has(engId)) translations.set(engId, text);
}

const GRIM = /\b(?:war|wars|bomb\w*|missiles?|nuclear|guns?|shot|shoot\w*|dead|die[ds]?|dying|death|corpse\w*|blood\w*|drugs?|invasion|troops)\b/i;

/** Lower is better: medium-length, everyday sentences read best as examples. */
function exampleCost(text) {
  return (
    Math.abs(text.length - 50) +
    (/\b(?:Tom|Mary|Yanni|Sami|Ziri|Skura)\b/.test(text) ? 25 : 0) +
    (GRIM.test(text) ? 60 : 0)
  );
}

const KEEP = 4;
function addCandidate(map, word, candidate) {
  const list = map.get(word) ?? [];
  list.push(candidate);
  list.sort((a, b) => a.cost - b.cost);
  if (list.length > KEEP) list.pop();
  map.set(word, list);
}

const paired = new Map();
const unpaired = new Map();
const unknownTokens = new Map();
const verbUses = new Map();
const nounUses = new Map();
const BEFORE_VERB = new Set("to i you we they don't can will would should could must let's didn't doesn't won't can't".split(' '));
const BEFORE_NOUN = new Set('the a an my your his her its our their this that some any no of'.split(' '));
const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
for await (const line of readLines('eng_sentences.tsv.bz2')) {
  const [id, , text] = line.split('\t');
  if (!text || text.length < 15 || text.length > 110 || BLOCKED.test(text)) continue;
  const vi = translations.get(id);
  const target = vi ? paired : unpaired;
  const candidate = { cost: exampleCost(text), example: vi ? [text, vi] : [text] };
  const tokens = tokenize(text);
  const words = phrasesIn(tokens);
  let previous = '';
  for (const token of tokens) {
    if (BEFORE_VERB.has(previous)) count(verbUses, token);
    else if (BEFORE_NOUN.has(previous)) count(nounUses, token);
    previous = token;
    const lemma = lemmaOf(token);
    if (lemma) words.add(lemma);
    else if (new RegExp(`[a-z,] ${token}\\b`).test(text)) {
      count(unknownTokens, token);
    }
  }
  for (const word of words) {
    const worst = target.get(word);
    if (worst?.length === KEEP && worst[KEEP - 1].cost <= candidate.cost) continue;
    addCandidate(target, word, candidate);
  }
}

function pickExamples(word, entry) {
  const mentionsWord = (en) =>
    isPhrase(word)
      ? phrasesIn(tokenize(en)).has(word)
      : tokenize(en).some((t) => lemmaOf(t) === word || t === word.toLowerCase());
  const picked = [];
  const add = (example, max) => {
    if (picked.length < max && !picked.some((p) => p[0] === example[0])) picked.push(example);
  };
  const phrases = entry.examples
    .filter(
      ([en]) =>
        en.length <= 110 &&
        en.split(' ').length >= 3 &&
        !BLOCKED.test(en) &&
        mentionsWord(en),
    )
    // Full sentences teach usage better than "to improve one's life"
    .sort((a, b) => Number(/^to /.test(a[0])) - Number(/^to /.test(b[0])));
  // Sentences first, but leave room for one phrase tied to the dictionary senses
  for (const { example } of paired.get(word) ?? []) add(example, phrases.length ? 2 : MAX_EXAMPLES);
  for (const example of phrases) add(example, MAX_EXAMPLES);
  for (const { example } of paired.get(word) ?? []) add(example, MAX_EXAMPLES);
  for (const { example } of unpaired.get(word) ?? []) add(example, MIN_EXAMPLES);
  return picked;
}

/**
 * Wiktionary puts nouns first, even for words such as "say" or "want"; lead with the common use.
 * "Form of ..." notes go last, so that "including" opens with its meaning.
 */
function orderMeanings(word, entry) {
  const groups = [...entry.meanings].map(([pos, senses]) => [
    pos,
    [...senses.filter((s) => !s.base), ...senses.filter((s) => s.base)],
  ]);
  const hasMeaning = ([, senses]) => !senses[0].base;
  const isFirst = (pos) =>
    supplement.firstPos[word]
      ? pos === supplement.firstPos[word]
      : (verbUses.get(word) ?? 0) > 2 * (nounUses.get(word) ?? 0) && /động từ$/i.test(pos);
  const ordered = [
    ...groups.filter(([pos]) => isFirst(pos)),
    ...groups.filter(([pos]) => !isFirst(pos)),
  ];
  return [...ordered.filter(hasMeaning), ...ordered.filter((group) => !hasMeaning(group))];
}

function usIpaOf(term) {
  // As written first: "US" in "US Virgin Islands" is not the pronoun
  const parts = term.split(' ').map((word) => usIpa.get(word) ?? usIpa.get(word.toLowerCase()));
  return parts.every(Boolean) ? parts.join(' ') : undefined;
}

const shards = new Map([...'abcdefghijklmnopqrstuvwxyz'].map((letter) => [letter, {}]));
const stats = { entries: 0, phrases: 0, aliases: aliases.size, ipa: 0, twoExamples: 0 };
const allWords = [...entries.keys(), ...aliases.keys()].sort((a, b) => (a < b ? -1 : 1));
for (const word of allWords) {
  const shard = shards.get(word.charAt(0).toLowerCase());
  const alias = aliases.get(word);
  if (alias) {
    shard[word] = alias;
    continue;
  }
  const entry = entries.get(word);
  const us = usIpaOf(word) ?? entry.us;
  const uk = entry.uk === us ? undefined : entry.uk;
  const examples = handwritten.examples[word] ?? pickExamples(word, entry);
  shard[word] = {
    ...(us && { u: us }),
    ...(uk && { k: uk }),
    m: orderMeanings(word, entry).map(([pos, senses]) => [
      pos,
      senses.slice(0, MAX_SENSES).map((s) => s.text),
    ]),
    ...(examples.length > 0 && { x: examples }),
  };
  stats.entries++;
  if (isPhrase(word)) stats.phrases++;
  if (us || uk) stats.ipa++;
  if (examples.length >= 2) stats.twoExamples++;
}

await mkdir(OUT_DIR, { recursive: true });
for (const [letter, shard] of shards) {
  // One entry per line keeps diffs of regenerated data readable
  const lines = Object.entries(shard).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`);
  await writeFile(path.join(OUT_DIR, `${letter}.json`), `{\n${lines.join(',\n')}\n}\n`);
}

console.log(stats);
console.log(
  'Frequent words without an entry:',
  [...unknownTokens]
    .filter(([, count]) => count >= 40)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 200)
    .map(([word]) => word)
    .join(' '),
);
