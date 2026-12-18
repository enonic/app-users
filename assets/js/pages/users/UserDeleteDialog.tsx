import { useStore } from '@nanostores/preact';

import {
  deletePrincipals,
  principalName,
  useCurrentNames,
  useUsers,
} from '../../entities/principal';
import { useHostFrame } from '../../shared/host';
import { DeleteConfirmDialog } from '../../shared/ui/dialogs/DeleteConfirmDialog';
import { usersDeletion } from './model/deletion.store';
import { usersSelection } from './model/selection.store';
import { refreshUsersScreen } from './model/users.screen';

export type UserDeleteDialogProps = {
  activeKey?: string;
  onCloseItem: () => void;
  'data-component'?: string;
};

const USER_DELETE_DIALOG_NAME = 'UserDeleteDialog';

export function UserDeleteDialog({
  activeKey,
  onCloseItem,
  'data-component': componentName = USER_DELETE_DIALOG_NAME,
}: UserDeleteDialogProps) {
  const targets = useStore(usersDeletion.$payload);
  const { items } = useUsers();
  const { notify } = useHostFrame();

  // ? A hidden target is a copy kept from an earlier page: its name is read again when the dialog opens.
  const names = useCurrentNames(targets, items);
  const current = (targets ?? []).map(({ key, displayName }) => ({
    key,
    displayName: names.get(key) ?? displayName,
  }));

  const deleteTargets = current.map(({ key, displayName }) => ({
    key,
    name: principalName(key),
    label: displayName,
  }));

  return (
    <DeleteConfirmDialog
      data-component={componentName}
      open={targets !== undefined}
      targets={deleteTargets}
      onClose={usersDeletion.close}
      onConfirm={() => {
        const confirmed = current;
        usersDeletion.close();

        void deletePrincipals(confirmed, {
          // The re-read also unticks a refused target that was deleted elsewhere while hidden.
          resync: () => void refreshUsersScreen(),
          closeItem: onCloseItem,
          activeKey,
          selection: usersSelection,
        }).then(({ success, failures }) => {
          if (success !== undefined) {
            notify('success', success);
          }
          failures.forEach((failure) => notify('error', failure));
        });
      }}
    />
  );
}

UserDeleteDialog.displayName = USER_DELETE_DIALOG_NAME;
