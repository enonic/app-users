import { describe, expect, it } from 'vite-plus/test';

import { isEmailAddress } from './email';

describe('isEmailAddress', () => {
  it.each([
    'a@b.c',
    'first.last+tag@sub.example.co',
    "o'neil@x-y.io",
    'æøå@blåbær.no',
    'a!#$%&*/=?^_`{|}~-b@c.d',
  ])('accepts %s', (address) => {
    expect(isEmailAddress(address)).toBe(true);
  });

  // The five addresses of #2910, each refused by XP on save.
  it.each(['ww:1@mail.by', 'ww.@mail.by.', 'test)@mail.com', 'test.@mail.com', 'test,@mail.com'])(
    'refuses %s, which XP refuses',
    (address) => {
      expect(isEmailAddress(address)).toBe(false);
    },
  );

  it.each(['.a@b.c', 'a.@b.c', 'a..b@c.d'])(
    'refuses the misplaced dot in the name of %s',
    (address) => {
      expect(isEmailAddress(address)).toBe(false);
    },
  );

  it.each(['a@.b.c', 'a@b.c.', 'a@b..c'])(
    'refuses the misplaced dot in the host of %s',
    (address) => {
      expect(isEmailAddress(address)).toBe(false);
    },
  );

  it.each(['(', ')', '<', '>', ',', ';', ':', '"', '[', ']', '@', ' ', '\t', '\u007F'])(
    'refuses %j in the name',
    (special) => {
      expect(isEmailAddress(`a${special}b@c.d`)).toBe(false);
    },
  );

  it.each(['_', '!', '/', ':', ' ', '．', '😀', '𝒜'])('refuses %j in the host', (illegal) => {
    expect(isEmailAddress(`a@b${illegal}c.d`)).toBe(false);
  });

  it.each(['a', 'a@', '@b.c'])('refuses %s, which lacks a side', (address) => {
    expect(isEmailAddress(address)).toBe(false);
  });

  // XP takes these; the form does not, so what is stored is always a bare address.
  it.each(['a@localhost', '"a b"@c.d', 'Name <a@b.c>', 'a@[1.2.3.4]', 'a\\b@c.d'])(
    'refuses %s by choice',
    (address) => {
      expect(isEmailAddress(address)).toBe(false);
    },
  );
});
