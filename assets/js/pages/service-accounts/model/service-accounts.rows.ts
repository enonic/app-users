import type { ReactNode } from 'react';

import { isSystemUser, type User } from '../../../entities/principal';
import type { BrowseRow } from '../../../widgets/browse-list/browse-list';

// No provider cell: every row is the system store's, so naming it would repeat the section's title.
export function toServiceAccountRow(user: User, icon?: ReactNode): BrowseRow {
  return {
    key: user.key,
    title: user.displayName,
    // The email, or the user name without one — as on the Users screen.
    subtitle: user.email || user.login,
    icon,
    // `su` and `anonymous` belong to the platform, not the operator.
    selectable: !isSystemUser(user.key),
  };
}
