import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import type { IdProvider } from '../../../entities/principal';
import {
  $idProviderEditor,
  $idProviderEditorApplication,
  $idProviderEditorErrors,
  closeIdProviderEditor,
  CONFIG_VIEW,
  markIdProviderEditorDisplayNameVisited,
  idProviderEditorDialog,
  idProviderNameCheck,
  openIdProviderEditor,
  openConfigForm,
  openIdProviderEditorAt,
  seedIdProviderEditorPermissions,
  setConfigFormDirty,
  updateIdProviderEditorForm,
} from './idprovider-editor.store';

const LDAP: IdProvider = {
  key: 'ldap',
  displayName: 'Company directory',
  mode: 'LOCAL',
  description: 'Everyone on staff',
  application: { key: 'com.example.ldap', displayName: 'LDAP login' },
  users: { total: 12 },
  groups: { total: 3 },
};

afterEach(() => {
  closeIdProviderEditor();
});

describe('openIdProviderEditor', () => {
  it('opens the whole wizard at its first step', () => {
    openIdProviderEditor({ mode: 'create' });

    const { open, layout, step } = $idProviderEditor.get();

    expect({ open, layout, step }).toEqual({ open: true, layout: 'wizard', step: 'general' });
  });

  it('derives the name from the display name until it is typed', () => {
    openIdProviderEditor({ mode: 'create' });
    updateIdProviderEditorForm({ displayName: 'Company directory' });

    expect($idProviderEditor.get().form.name).toBe('company-directory');
  });
});

describe('openIdProviderEditorAt', () => {
  it('opens one step of an existing provider, with the form seeded from it', () => {
    openIdProviderEditorAt(LDAP, 'permissions');

    const { open, mode, layout, step, form, saved, entity } = $idProviderEditor.get();

    expect({ open, mode, layout, step }).toEqual({
      open: true,
      mode: 'edit',
      layout: 'step',
      step: 'permissions',
    });
    expect(entity).toBe(LDAP);
    expect(form).toMatchObject({ name: 'ldap', application: 'com.example.ldap' });
    expect(saved).toEqual(form);
  });
});

describe('openConfigForm', () => {
  it('shows the config form in place of the step, clean each time it opens', () => {
    openIdProviderEditorAt(LDAP, 'general');
    openConfigForm();
    setConfigFormDirty(true);

    expect($idProviderEditor.get()).toMatchObject({ view: CONFIG_VIEW, viewDirty: true });

    idProviderEditorDialog.closeView();
    openConfigForm();

    expect($idProviderEditor.get()).toMatchObject({
      view: CONFIG_VIEW,
      viewDirty: false,
      step: 'general',
    });
  });
});

describe('seedIdProviderEditorPermissions', () => {
  const ADMINS = {
    principal: { key: 'role:system.admin', displayName: 'Administrator', type: 'role' },
    access: 'ADMINISTRATOR',
  } as const;
  const EDITORS = {
    principal: { key: 'group:system:editors', displayName: 'Editors', type: 'group' },
    access: 'READ',
  } as const;

  it('lands in the baseline, and keeps what was picked while the read was in flight', () => {
    openIdProviderEditor({ mode: 'edit', entity: LDAP });
    updateIdProviderEditorForm({ permissions: [EDITORS] });
    seedIdProviderEditorPermissions([ADMINS]);

    const { form, saved } = $idProviderEditor.get();

    expect(form.permissions).toEqual([ADMINS, EDITORS]);
    expect(saved.permissions).toEqual([ADMINS]);
  });

  it('starts a new provider from the defaults without making it dirty', () => {
    openIdProviderEditor({ mode: 'create' });
    seedIdProviderEditorPermissions([ADMINS]);

    expect($idProviderEditor.get().form.permissions).toEqual([ADMINS]);
    expect(idProviderEditorDialog.$dirty.get()).toBe(false);
  });
});

describe('$idProviderEditorErrors', () => {
  it('reports a taken name, and only once the local rules accept it', () => {
    openIdProviderEditor({ mode: 'create' });
    updateIdProviderEditorForm({ displayName: 'Company directory' });
    idProviderNameCheck.receive('company.directory', true);

    expect($idProviderEditorErrors.get().name).toBe('idProviders.dialog.idTaken');

    updateIdProviderEditorForm({ name: '' });

    expect($idProviderEditorErrors.get().name).toBe('idProviders.dialog.idRequired');
  });

  it('says nothing about a check that failed', () => {
    openIdProviderEditor({ mode: 'create' });
    updateIdProviderEditorForm({ displayName: 'Company directory' });
    idProviderNameCheck.fail('company.directory');

    expect($idProviderEditorErrors.get().name).toBeUndefined();
  });
});

describe('$idProviderEditorApplication', () => {
  it('follows the binding of the open wizard, and is empty once it closes', () => {
    openIdProviderEditor({ mode: 'create' });
    updateIdProviderEditorForm({ application: 'com.example.oidc' });

    expect($idProviderEditorApplication.get()).toBe('com.example.oidc');

    closeIdProviderEditor();

    expect($idProviderEditorApplication.get()).toBe('');
  });

  it('tells nobody about an edit of another field', () => {
    openIdProviderEditor({ mode: 'create' });
    updateIdProviderEditorForm({ application: 'com.example.oidc' });
    const listener = vi.fn();
    const unsubscribe = $idProviderEditorApplication.listen(listener);

    updateIdProviderEditorForm({ displayName: 'Intranet' });
    unsubscribe();

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('markIdProviderEditorDisplayNameVisited', () => {
  it('shows the error of a name derived from the display name', () => {
    openIdProviderEditor({ mode: 'create' });
    updateIdProviderEditorForm({ displayName: '.' });

    markIdProviderEditorDisplayNameVisited();

    expect($idProviderEditor.get().visited).toEqual(new Set(['displayName', 'name']));
  });

  it('leaves a typed name to its own field', () => {
    openIdProviderEditor({ mode: 'create' });
    updateIdProviderEditorForm({ name: 'typed' });

    markIdProviderEditorDisplayNameVisited();

    expect($idProviderEditor.get().visited).toEqual(new Set(['displayName']));
  });
});
