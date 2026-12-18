import { useStore } from '@nanostores/preact';
import { useMemo, useRef } from 'preact/hooks';

import type { SelectionStore } from '../../shared/selection';
import { type HeldItem, heldItems, withHeld } from './held-items';

/** What a section that narrows on the server hands `useBrowseSection` as `items`; the page stays `visible`. */
export function useHeldItems<T extends HeldItem>(
  page: readonly T[],
  selection: SelectionStore,
): readonly T[] {
  const selectedKeys = useStore(selection.$selected);
  const held = useRef<ReadonlyMap<string, T>>(new Map());

  // ! In render, not an effect: the copy has to be there when the new page arrives, or the tick is dropped.
  return useMemo(() => {
    held.current = heldItems(held.current, page, selectedKeys);
    return withHeld(page, held.current);
  }, [page, selectedKeys]);
}
