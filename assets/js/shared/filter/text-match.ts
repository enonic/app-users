/**
 * Whether a row's fields satisfy a free-text query, regardless of case and diacritics. A word occurs
 * inside a word of any field, in any order. A phrase in double quotes is words standing together in one
 * field, in the typed order, each from the start of a word — the reading XP gives Users.
 */
export function matchesEveryWord(query: string, fields: readonly (string | undefined)[]): boolean {
  const { words, phrases } = termsOf(query);
  if (words.length === 0 && phrases.length === 0) {
    return true;
  }

  const rows = fields.flatMap((field) => (field === undefined ? [] : [wordsOf(field)]));
  const haystack = rows.flat();

  return (
    words.every((word) => haystack.some((candidate) => candidate.includes(word))) &&
    phrases.every((phrase) => rows.some((row) => holdsPhrase(row, phrase)))
  );
}

//
// * Internal
//

type Terms = {
  words: string[];
  phrases: string[][];
};

const PHRASE = /"([^"]*)"/g;

// Splits a query into its quoted phrases and the words outside them. A quote left without its pair
// is no word character, so it falls away with the punctuation.
function termsOf(query: string): Terms {
  const phrases = [...query.matchAll(PHRASE)]
    .map(([, quoted]) => wordsOf(quoted))
    .filter((phrase) => phrase.length > 0);

  const words = wordsOf(query.replace(PHRASE, ' '));

  return { words, phrases };
}

// Whether a field's words hold the phrase: its words in a row, each starting the word it meets.
function holdsPhrase(row: readonly string[], phrase: readonly string[]): boolean {
  return row.some(
    (_, start) =>
      start + phrase.length <= row.length &&
      phrase.every((word, offset) => row[start + offset].startsWith(word)),
  );
}

// The words of a text, lowercased and stripped of diacritics; anything but a letter or digit ends one.
function wordsOf(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
}
