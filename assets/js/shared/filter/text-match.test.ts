import { describe, expect, it } from 'vite-plus/test';

import { matchesEveryWord } from './text-match';

const fields = ['Alice Ward', 'Ward staff'];

describe('matchesEveryWord', () => {
  it('matches everything for a blank query', () => {
    expect(matchesEveryWord('   ', fields)).toBe(true);
  });

  it('matches a fragment anywhere in a word of any field, whatever the case', () => {
    expect(matchesEveryWord('STAFF', fields)).toBe(true);
    expect(matchesEveryWord('ali', fields)).toBe(true);
    expect(matchesEveryWord('lic', fields)).toBe(true);
    expect(matchesEveryWord('ice', fields)).toBe(true);
  });

  it('does not match a fragment no word holds, or one spanning two words', () => {
    expect(matchesEveryWord('lix', fields)).toBe(false);
    expect(matchesEveryWord('eward', fields)).toBe(false);
  });

  it('ignores diacritics on either side', () => {
    expect(matchesEveryWord('jose', ['José Núñez'])).toBe(true);
    expect(matchesEveryWord('núñez', ['Jose Nunez'])).toBe(true);
  });

  it('splits words on punctuation, so a key or a hyphenated name matches by its parts', () => {
    expect(matchesEveryWord('admin', ['system.user.admin'])).toBe(true);
    expect(matchesEveryWord('smith', ['Anna Jones-Smith'])).toBe(true);
  });

  it('needs every word, in any order and across fields', () => {
    expect(matchesEveryWord('ward alice', fields)).toBe(true);
    expect(matchesEveryWord('alice staff', fields)).toBe(true);
    expect(matchesEveryWord('alice bob', fields)).toBe(false);
  });

  it('skips the fields a row does not have', () => {
    expect(matchesEveryWord('alice', ['Alice Ward', undefined])).toBe(true);
    expect(matchesEveryWord('alice', [undefined])).toBe(false);
  });
});

// The answers a running XP gave Users for the same terms and display names.
describe('matchesEveryWord, with a phrase in double quotes', () => {
  it('needs the words together and in the typed order', () => {
    expect(matchesEveryWord('"anna maria"', ['Anna Maria Berg'])).toBe(true);
    expect(matchesEveryWord('"anna maria"', ['Berg, Anna Maria'])).toBe(true);
    expect(matchesEveryWord('"anna maria"', ['Maria Anna Berg'])).toBe(false);
    expect(matchesEveryWord('"anna maria"', ['Anna Lena Maria Berg'])).toBe(false);
  });

  it('matches each word from the start of a word, never from inside one', () => {
    expect(matchesEveryWord('"ann mar"', ['Anna Maria Berg'])).toBe(true);
    expect(matchesEveryWord('"anna maria"', ['Annabel Marian Berg'])).toBe(true);
    expect(matchesEveryWord('"a m"', ['Anna and Maria'])).toBe(true);
    expect(matchesEveryWord('"nna aria"', ['Anna Maria Berg'])).toBe(false);
    expect(matchesEveryWord('"anna maria"', ['AnnaMaria Berg'])).toBe(false);
  });

  it('reads one quoted word from the start of a word too', () => {
    expect(matchesEveryWord('"anna"', ['Anna Maria Berg'])).toBe(true);
    expect(matchesEveryWord('"nna"', ['Anna Maria Berg'])).toBe(false);
    expect(matchesEveryWord('nna', ['Anna Maria Berg'])).toBe(true);
  });

  it('keeps a phrase inside one field', () => {
    expect(matchesEveryWord('"anna maria"', ['Berg Five', 'Anna Maria'])).toBe(true);
    expect(matchesEveryWord('"anna maria"', ['Anna Six', 'Maria Berg'])).toBe(false);
  });

  it('takes punctuation for a word boundary on either side, and ignores case and diacritics', () => {
    expect(matchesEveryWord('"anna maria"', ['Anna-Maria Berg'])).toBe(true);
    expect(matchesEveryWord('"anna-maria"', ['anna_maria berg'])).toBe(true);
    expect(matchesEveryWord('"maria example"', ['anna.maria@example.com'])).toBe(true);
    expect(matchesEveryWord('"JOSE nunez"', ['José Núñez'])).toBe(true);
  });

  it('mixes with unquoted words, which still match as fragments in any field', () => {
    expect(matchesEveryWord('"anna maria" erg', ['Anna Maria Berg'])).toBe(true);
    expect(matchesEveryWord('nna "maria berg"', ['Anna Maria Berg'])).toBe(true);
    expect(matchesEveryWord('"anna maria" berg', ['Anna Maria', 'berg@example.com'])).toBe(true);
    expect(matchesEveryWord('"anna maria" olsen', ['Anna Maria Berg'])).toBe(false);
  });

  it('needs every phrase', () => {
    expect(matchesEveryWord('"anna maria" "maria berg"', ['Anna Maria Berg'])).toBe(true);
    expect(matchesEveryWord('"anna maria""maria berg"', ['Anna Maria Berg'])).toBe(true);
    expect(matchesEveryWord('"anna maria" "berg anna"', ['Anna Maria Berg'])).toBe(false);
  });

  it('reads the words after a quote left open as unquoted', () => {
    expect(matchesEveryWord('"anna maria', ['Maria Anna Berg'])).toBe(true);
    expect(matchesEveryWord('"nna aria', ['AnnaMaria Berg'])).toBe(true);
    expect(matchesEveryWord('anna maria"', ['Maria Anna Berg'])).toBe(true);
  });

  it('ignores a phrase with no word in it', () => {
    expect(matchesEveryWord('""', fields)).toBe(true);
    expect(matchesEveryWord('" "', fields)).toBe(true);
    expect(matchesEveryWord('"" alice', fields)).toBe(true);
    expect(matchesEveryWord('"" bob', fields)).toBe(false);
  });
});
