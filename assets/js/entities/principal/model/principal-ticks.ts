import type { SelectionStore } from '../../../shared/selection';
import { fetchPrincipalsByKeys } from '../api/principal-search.api';

/**
 * Unticks the principals nothing answers to any more. For a section that pages on the server: a tick
 * its page lacks — `listed` is the page — is either hidden by the query or deleted, and only a read
 * by key can tell which.
 *
 * ! A failed or cancelled read keeps every tick: a hiccup must not undo what the operator chose.
 */
export async function untickGone(
  selection: SelectionStore,
  listed: readonly string[],
  signal?: AbortSignal,
): Promise<void> {
  const onPage = new Set(listed);
  const asked = [...selection.$selected.get()].filter((key) => !onPage.has(key));
  if (asked.length === 0) {
    return;
  }

  await fetchPrincipalsByKeys(asked, signal).match(
    (found) => {
      if (signal?.aborted) {
        return;
      }

      const alive = new Set<string>(found.map(({ key }) => key));
      asked.filter((key) => !alive.has(key)).forEach((key) => selection.toggle(key, false));
    },
    () => undefined,
  );
}
