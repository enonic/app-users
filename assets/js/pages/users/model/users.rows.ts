import type { ReactNode } from 'react';

import type { User } from '../../../entities/principal';
import type { BrowseRow } from '../../../widgets/browse-list/browse-list';

export function toUserRow(user: User, icon?: ReactNode): BrowseRow {
  return {
    key: user.key,
    title: user.displayName,
    // ! `||`, not `??`: the server saves a cleared email as an empty string. A user without one falls
    // ! back to the user name, so the line under the display name is never blank.
    subtitle: user.email || user.login,
    icon,
    // Provenance: the provider's name, which the list is ordered by.
    meta: [user.idProvider],
  };
}
