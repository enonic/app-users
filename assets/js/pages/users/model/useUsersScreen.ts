import { useStore } from '@nanostores/preact';
import { useEffect } from 'preact/hooks';

import { forgetUsers } from '../../../entities/principal';
import { $usersQuery } from './query.store';
import { reloadUsersScreen } from './users.screen';

/**
 * Reloads the screen whenever what is asked of the server changes.
 *
 * The query store is the single trigger: it is computed from the filter's terms and the sort, and any
 * change means a new first page — offsets from the old query would point into a different result set.
 */
export function useUsersScreen(): void {
  const asked = useStore($usersQuery);

  useEffect(() => {
    void reloadUsersScreen();
  }, [asked]);

  /*
   * The cached details go with the section: a key loaded here means nothing once the list is left.
   *
   * Leaving is safe whatever order these hooks are called in — this cleanup and `useBrowseSection`'s
   * `clearUsersQuery` run synchronously in the same unmount.
   */
  useEffect(() => forgetUsers, []);
}
