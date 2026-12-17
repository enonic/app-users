import { describe, expect, it } from 'vite-plus/test';

import { heldItems, withHeld } from './held-items';

type Item = { key: string; displayName: string };

function item(key: string, displayName = key): Item {
  return { key, displayName };
}

function keys(...list: string[]): ReadonlySet<string> {
  return new Set(list);
}

const NONE: ReadonlyMap<string, Item> = new Map();

describe('heldItems', () => {
  it('copies the ticked items the page lists', () => {
    const held = heldItems(NONE, [item('a'), item('b')], keys('b'));

    expect([...held.keys()]).toEqual(['b']);
  });

  it('keeps the copy once the page no longer lists the item', () => {
    const before = heldItems(NONE, [item('a'), item('b')], keys('a', 'b'));

    const held = heldItems(before, [item('a')], keys('a', 'b'));

    expect([...held.keys()]).toEqual(['a', 'b']);
  });

  it('takes the page’s item over the copy while it is listed', () => {
    const before = heldItems(NONE, [item('a', 'Old')], keys('a'));

    const held = heldItems(before, [item('a', 'New')], keys('a'));

    expect(held.get('a')?.displayName).toBe('New');
  });

  it('drops the copy with the tick', () => {
    const before = heldItems(NONE, [item('a'), item('b')], keys('a', 'b'));

    const held = heldItems(before, [], keys('a'));

    expect([...held.keys()]).toEqual(['a']);
  });

  it('holds nothing for a tick that was never listed', () => {
    const held = heldItems(NONE, [item('a')], keys('a', 'ghost'));

    expect([...held.keys()]).toEqual(['a']);
  });
});

describe('withHeld', () => {
  it('is the page itself when it lists every held item', () => {
    const page = [item('a'), item('b')];

    expect(withHeld(page, heldItems(NONE, page, keys('a')))).toBe(page);
  });

  it('puts the hidden items after the page, by display name', () => {
    const all = [item('a', 'Zed'), item('b', 'beta'), item('c', 'Alpha'), item('d')];
    const held = heldItems(NONE, all, keys('a', 'b', 'c', 'd'));

    const items = withHeld([item('d')], held);

    expect(items.map(({ key }) => key)).toEqual(['d', 'c', 'b', 'a']);
  });
});
