import { useStore } from '@nanostores/preact';

import { deletePrincipals, principalName } from '../../entities/principal';
import { useHostFrame } from '../../shared/host';
import { DeleteConfirmDialog } from '../../shared/ui/dialogs/DeleteConfirmDialog';
import { serviceAccountsDeletion } from './model/deletion.store';
import { serviceAccountsSelection } from './model/selection.store';
import { refreshServiceAccountsScreen } from './model/service-accounts.screen';

export type ServiceAccountDeleteDialogProps = {
  activeKey?: string;
  onCloseItem: () => void;
  'data-component'?: string;
};

const SERVICE_ACCOUNT_DELETE_DIALOG_NAME = 'ServiceAccountDeleteDialog';

export function ServiceAccountDeleteDialog({
  activeKey,
  onCloseItem,
  'data-component': componentName = SERVICE_ACCOUNT_DELETE_DIALOG_NAME,
}: ServiceAccountDeleteDialogProps) {
  const targets = useStore(serviceAccountsDeletion.$payload);
  const { notify } = useHostFrame();

  const deleteTargets = (targets ?? []).map((user) => ({
    key: user.key,
    name: principalName(user.key),
    label: user.displayName,
  }));

  return (
    <DeleteConfirmDialog
      data-component={componentName}
      open={targets !== undefined}
      targets={deleteTargets}
      onClose={serviceAccountsDeletion.close}
      onConfirm={() => {
        const confirmed = targets ?? [];
        serviceAccountsDeletion.close();

        void deletePrincipals(confirmed, {
          // The re-read also unticks a refused target that was deleted elsewhere while hidden.
          resync: () => void refreshServiceAccountsScreen(),
          closeItem: onCloseItem,
          activeKey,
          selection: serviceAccountsSelection,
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

ServiceAccountDeleteDialog.displayName = SERVICE_ACCOUNT_DELETE_DIALOG_NAME;
