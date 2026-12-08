/**
 * Whether a row's fields satisfy a free-text query: every word of the query occurs inside a word of at
 * least one field, regardless of case and diacritics. The words need not share a field or an order.
 */
export function matchesEveryWord(query: string, fields: readonly (string | undefined)[]): boolean {
  const words = wordsOf(query);
  if (words.length === 0) {
    return true;
  }

  const haystack = fields.flatMap((field) => (field === undefined ? [] : wordsOf(field)));

  return words.every((word) => haystack.some((candidate) => candidate.includes(word)));
}

function wordsOf(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
}
