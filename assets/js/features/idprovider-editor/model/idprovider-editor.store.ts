import { computed } from 'nanostores';

import {
  createPrincipalNameCheck,
  type IdProvider,
  type IdProviderPermission,
} from '../../../entities/principal';
import { createStepDialogStore, type StepDialogExternal } from '../../../shared/step-dialog';
import { ID_PROVIDER_EDITOR_STEPS, type IdProviderEditorStep } from './idprovider-editor-steps';
import {
  initialIdProviderForm,
  mergePermissions,
  nextIdProviderForm,
  sameIdProviderForm,
  validateIdProviderForm,
  type IdProviderForm,
  type IdProviderFormField,
} from './idprovider-form';

export const idProviderNameCheck = createPrincipalNameCheck('idProvider');

// A name a provider already answers to is an error like any other; while the answer is on its way, the
// name holds the later steps back without a message.
const $idProviderNameExternal = computed(
  idProviderNameCheck.$state,
  (check): StepDialogExternal<IdProviderFormField> => ({
    errors: check.status === 'taken' ? { name: 'idProviders.dialog.idTaken' } : {},
    busy: check.status === 'pending' ? ['name'] : [],
  }),
);

export const idProviderEditorDialog = createStepDialogStore<
  IdProviderEditorStep,
  IdProviderFormField,
  IdProviderForm,
  IdProvider
>({
  steps: ID_PROVIDER_EDITOR_STEPS,
  titleKey: 'idProviders.dialog.createTitle',
  initialForm: (payload) => initialIdProviderForm(payload),
  validate: (form, { mode }) => validateIdProviderForm(form, mode),
  same: sameIdProviderForm,
  next: nextIdProviderForm,
  $external: $idProviderNameExternal,
  reset: idProviderNameCheck.forget,
});

export const $idProviderEditor = idProviderEditorDialog.$state;
export const $idProviderEditorErrors = idProviderEditorDialog.$errors;

/**
 * The application an open wizard binds, empty while it is closed. A string, so a keystroke anywhere else in
 * the form notifies nobody who reads only this.
 */
export const $idProviderEditorApplication = computed($idProviderEditor, ({ open, form }) =>
  open ? form.application : '',
);

export const openIdProviderEditor = idProviderEditorDialog.open;

export function openIdProviderEditorAt(provider: IdProvider, step: IdProviderEditorStep): void {
  idProviderEditorDialog.openAt(provider, step, provider.displayName);
}

export const closeIdProviderEditor = idProviderEditorDialog.close;

export const CONFIG_VIEW = 'config';

export function openConfigForm(): void {
  idProviderEditorDialog.openView(CONFIG_VIEW);
}

export const setConfigFormDirty = idProviderEditorDialog.setViewDirty;
export const markIdProviderEditorFieldVisited = idProviderEditorDialog.markVisited;
export const updateIdProviderEditorForm = idProviderEditorDialog.update;

/**
 * The permissions the wizard starts from, which arrive after it opens: the provider's own list on an edit,
 * the platform's defaults on a create. Once per open — the first answer is the baseline.
 */
export function seedIdProviderEditorPermissions(
  permissions: readonly IdProviderPermission[],
): void {
  // The picks made while the read was in flight survive it.
  idProviderEditorDialog.seed({ permissions }, (seeded, current) => ({
    permissions: mergePermissions(seeded.permissions ?? [], current.permissions),
  }));
}

/** In the create wizard the display name is also where the name comes from, so it asks the same question. */
export function setIdProviderEditorDisplayName(displayName: string): void {
  updateIdProviderEditorForm({ displayName });
  idProviderEditorDialog.markVisited('displayName');
  askWhetherNameIsFree();
}

// A name still derived from the display name was decided there, so leaving it shows the name's error too.
export function markIdProviderEditorDisplayNameVisited(): void {
  markIdProviderEditorFieldVisited('displayName');
  if ($idProviderEditor.get().form.nameEdited !== true) {
    markIdProviderEditorFieldVisited('name');
  }
}

export function setIdProviderEditorName(name: string, { immediate = false } = {}): void {
  updateIdProviderEditorForm({ name });
  idProviderEditorDialog.markVisited('name');
  askWhetherNameIsFree({ immediate });
}

//
// * Internal
//

// Only the create wizard asks: an edit cannot rename, so its name is nobody's to take. A provider sits
// inside no provider, hence the empty scope.
function askWhetherNameIsFree({ immediate = false } = {}): void {
  const { form, mode } = $idProviderEditor.get();

  if (mode === 'create') {
    idProviderNameCheck.ask('', form.name, { immediate });
  }
}
