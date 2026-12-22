import {
  FormRenderer,
  ValidationVisibilityProvider,
  type ValidationVisibility,
} from '@enonic/input-types';
import { Button } from '@enonic/ui';
import { ActionDialog } from '@enonic/ui-kit';
import { useStore } from '@nanostores/preact';
import { useEffect, useMemo } from 'preact/hooks';

import { useHostFrame } from '../../../shared/host';
import { useI18n } from '../../../shared/i18n';
import type { StepDialogViewProps } from '../../../shared/step-dialog/StepDialog';
import { $idProviderApplications } from '../model/idprovider-applications';
import { editsStoredIdProviderConfig } from '../model/idprovider-config-effective';
import {
  isConfigChanged,
  isConfigValid,
  openConfigTree,
  savedConfigOf,
} from '../model/idprovider-config-tree';
import { CONFIG_INPUT_TYPES } from '../model/idprovider-config-types';
import { $idProviderConfig, retryIdProviderConfigLoad } from '../model/idprovider-config.store';
import {
  $idProviderEditor,
  $idProviderEditorApplication,
  setConfigFormDirty,
  updateIdProviderEditorForm,
} from '../model/idprovider-editor.store';

export type ConfigFormProps = StepDialogViewProps & {
  'data-component'?: string;
};

const CONFIG_FORM_NAME = 'ConfigForm';

/**
 * The view of the ID provider editor with the bound application's own configuration form, over a tree of
 * its own that Cancel throws away. Apply hands the tree to the wizard, whose Save writes it with the rest.
 */
export function ConfigForm({
  question,
  onCancel,
  'data-component': componentName = CONFIG_FORM_NAME,
}: ConfigFormProps) {
  const application = useStore($idProviderEditorApplication);
  const applications = useStore($idProviderApplications);
  const session = useStore($idProviderConfig);
  const { notify } = useHostFrame();

  const applicationName =
    applications.find(({ key }) => key === application)?.displayName ?? application;

  const title = useI18n('idProviders.dialog.configTitle', applicationName);
  const loadingLabel = useI18n('idProviders.dialog.configLoading');
  const failedLabel = useI18n('idProviders.dialog.configFailed');
  const cancelLabel = useI18n('browse.dialog.cancel');
  const applyLabel = useI18n('idProviders.dialog.configApply');

  // ! One tree per open: the form edits it in place, so a new one per render would drop every keystroke.
  // ! It starts from what was applied before, else from what is stored.
  const editing = useMemo(() => {
    if (session.status !== 'ready' || session.application !== application) {
      return undefined;
    }
    const { form, mode, entity } = $idProviderEditor.get();
    const tree = openConfigTree(session.form, form.config ?? session.stored);
    const bound = mode === 'edit' ? (entity?.application?.key ?? '') : '';
    // A configuration applied or stored before, and already breaking the form, shows what is wrong at once;
    // one being started from the defaults waits for the user, as any fresh form does.
    const filled =
      form.config !== undefined ||
      editsStoredIdProviderConfig({ application, applied: form.config, bound });
    const broken = filled && !isConfigValid(session.form, tree);
    return { form: session.form, tree, opened: savedConfigOf(tree), broken };
  }, [session, application]);

  // ! Derived, not stored: a broken configuration has to show its errors on the very first frame.
  const visibility: ValidationVisibility = editing?.broken === true ? 'all' : 'interactive';

  // Opening on a failed load reads the binding again, so one failed request does not lock the form.
  useEffect(() => {
    retryIdProviderConfigLoad(application);
  }, [application]);

  // What closing would lose follows the tree the form edits; the wizard asks before it drops it.
  useEffect(() => {
    if (editing === undefined) {
      return;
    }
    const recheck = (): void => {
      setConfigFormDirty(isConfigChanged(editing.tree, editing.opened));
    };
    recheck();
    editing.tree.onChanged(recheck);
    return () => editing.tree.unChanged(recheck);
  }, [editing]);

  // Apply closes through the action's own close; the wizard's guard lets that one through unasked.
  const apply = (): void => {
    if (editing === undefined) {
      return;
    }

    // ! Against the tree as it opened, defaults and all: the save writes those anyway, so an Apply that
    // ! changes nothing leaves the wizard clean and an edit's stored tree untouched.
    if (isConfigChanged(editing.tree, editing.opened)) {
      updateIdProviderEditorForm({ config: savedConfigOf(editing.tree) });
    }
  };

  return (
    <ActionDialog.Content data-component={componentName} size="wide">
      <ActionDialog.DefaultHeader title={title} withClose />

      <ActionDialog.Body>
        {session.status === 'loading' && <p className="text-subtle text-base">{loadingLabel}</p>}
        {session.status === 'error' && (
          <p className="text-error text-base" role="alert">
            {failedLabel}
          </p>
        )}
        {editing !== undefined && (
          <ValidationVisibilityProvider visibility={visibility}>
            <FormRenderer
              form={editing.form}
              propertySet={editing.tree.getRoot()}
              applicationKey={application}
              registry={CONFIG_INPUT_TYPES}
              enabled
              notify={(message) => notify('warning', message)}
            />
          </ValidationVisibilityProvider>
        )}
      </ActionDialog.Body>

      <ActionDialog.Footer question={question}>
        <Button
          variant="text"
          size="lg"
          label={cancelLabel}
          // ! Takes no focus from the field, as the kit's own controls do: "Keep editing" returns there.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onCancel}
        />
        <ActionDialog.Action label={applyLabel} disabled={editing === undefined} onClick={apply} />
      </ActionDialog.Footer>
    </ActionDialog.Content>
  );
}

ConfigForm.displayName = CONFIG_FORM_NAME;
