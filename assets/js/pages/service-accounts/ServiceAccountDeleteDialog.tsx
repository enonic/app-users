import { useStore } from '@nanostores/preact';

import {
  deletePrincipals,
  principalName,
  useCurrentNames,
  useServiceAccounts,
} from '../../entities/principal';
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
  const { items } = useServiceAccounts();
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
      onClose={serviceAccountsDeletion.close}
      onConfirm={() => {
        const confirmed = current;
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
