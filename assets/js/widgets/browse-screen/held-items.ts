import { sortByDisplayName } from '../browse-list/browse-sort';

export type HeldItem = { key: string; displayName: string };

/**
 * A copy of every ticked item, for a section whose page is one query's answer: taken while the row is
 * listed, kept once the query hides it, gone with the tick.
 */
export function heldItems<T extends HeldItem>(
  previous: ReadonlyMap<string, T>,
  page: readonly T[],
  selectedKeys: ReadonlySet<string>,
): ReadonlyMap<string, T> {
  const listed = new Map(page.map((item) => [item.key, item]));
  const held = new Map<string, T>();

  selectedKeys.forEach((key) => {
    const item = listed.get(key) ?? previous.get(key);
    if (item !== undefined) {
      held.set(key, item);
    }
  });

  return held;
}

/** The page, then the held items it lacks by display name. The page itself when it lacks none. */
export function withHeld<T extends HeldItem>(
  page: readonly T[],
  held: ReadonlyMap<string, T>,
): readonly T[] {
  const listed = new Set(page.map(({ key }) => key));
  const hidden = [...held.values()].filter(({ key }) => !listed.has(key));

  return hidden.length === 0 ? page : [...page, ...sortByDisplayName(hidden, 'asc')];
}
