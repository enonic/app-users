import { useEffect, useRef, useState } from 'preact/hooks';

import { fetchPrincipalsByKeys } from '../api/principal-search.api';

type Keyed = { key: string };

const NONE: ReadonlyMap<string, string> = new Map();

/**
 * The display names the server holds now for the `targets` that `listed` lacks: such a target is a copy
 * kept from an earlier page, and nothing renames it. Empty until answered, and when the read fails.
 */
export function useCurrentNames(
  targets: readonly Keyed[] | undefined,
  listed: readonly Keyed[],
): ReadonlyMap<string, string> {
  const [names, setNames] = useState(NONE);

  const onPage = new Set(listed.map(({ key }) => key));
  const asked = (targets ?? []).map(({ key }) => key).filter((key) => !onPage.has(key));
  const askedRef = useRef(asked);
  askedRef.current = asked;
  const askedKey = asked.join('\n');

  useEffect(() => {
    // ! Reset first: an answer for the previous targets must not name these.
    setNames(NONE);

    if (askedRef.current.length === 0) {
      return;
    }

    const controller = new AbortController();

    void fetchPrincipalsByKeys(askedRef.current, controller.signal).match(
      (found) => {
        if (!controller.signal.aborted) {
          setNames(new Map(found.map(({ key, displayName }) => [key, displayName])));
        }
      },
      () => undefined,
    );

    return () => controller.abort();
  }, [askedKey]);

  return names;
}
