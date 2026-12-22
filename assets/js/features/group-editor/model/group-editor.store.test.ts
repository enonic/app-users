import { ok } from 'neverthrow';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { receiveIdProviderNames, type Group } from '../../../entities/principal';
import {
  $groupEditor,
  $groupEditorErrors,
  $groupEditorProviders,
  closeGroupEditor,
  markGroupEditorDisplayNameVisited,
  groupNameCheck,
  openGroupEditor,
  openGroupEditorAt,
  seedGroupEditorLists,
  updateGroupEditorForm,
} from './group-editor.store';

const MANAGERS: Group = {
  type: 'group',
  key: 'group:store:managers',
  displayName: 'Managers',
  description: 'Runs the shops',
};

afterEach(() => {
  closeGroupEditor();
});

describe('openGroupEditor', () => {
  it('opens the whole wizard at its first step', () => {
    openGroupEditor({ mode: 'create' });

    const { open, layout, step } = $groupEditor.get();

    expect({ open, layout, step }).toEqual({ open: true, layout: 'wizard', step: 'idProvider' });
  });

  it('derives the name from the display name until it is typed', () => {
    openGroupEditor({ mode: 'create' });
    updateGroupEditorForm({ displayName: 'Store Managers' });

    expect($groupEditor.get().form.name).toBe('store.managers');
  });
});

describe('openGroupEditorAt', () => {
  it('opens one step of an existing group, with the form seeded from it', () => {
    openGroupEditorAt(MANAGERS, 'members');

    const { open, mode, layout, step, form, saved, entity } = $groupEditor.get();

    expect({ open, mode, layout, step }).toEqual({
      open: true,
      mode: 'edit',
      layout: 'step',
      step: 'members',
    });
    expect(entity).toBe(MANAGERS);
    expect(form).toMatchObject({
      idProvider: 'store',
      name: 'managers',
      description: 'Runs the shops',
    });
    expect(saved).toEqual(form);
  });
});

describe('seedGroupEditorLists', () => {
  const ALICE = { key: 'user:store:alice', displayName: 'Alice', type: 'user' } as const;
  const BOB = { key: 'user:store:bob', displayName: 'Bob', type: 'user' } as const;

  it('lands in the baseline, and keeps what was picked while the read was in flight', () => {
    openGroupEditor({ mode: 'edit', entity: MANAGERS });
    updateGroupEditorForm({ members: [BOB] });
    seedGroupEditorLists({ members: [ALICE], roles: [] });

    const { form, saved } = $groupEditor.get();

    expect(form.members).toEqual([ALICE, BOB]);
    expect(saved.members).toEqual([ALICE]);
  });
});

describe('$groupEditorErrors', () => {
  it('reports a taken name, and only once the local rules accept it', () => {
    openGroupEditor({ mode: 'create' });
    updateGroupEditorForm({ idProvider: 'store', displayName: 'Managers' });
    groupNameCheck.receive('group:store:managers', true);

    expect($groupEditorErrors.get().name).toBe('groups.dialog.idTaken');

    updateGroupEditorForm({ name: '' });

    expect($groupEditorErrors.get().name).toBe('groups.dialog.idRequired');
  });

  it('says nothing about a check that failed', () => {
    openGroupEditor({ mode: 'create' });
    updateGroupEditorForm({ idProvider: 'store', displayName: 'Managers' });
    groupNameCheck.fail('group:store:managers');

    expect($groupEditorErrors.get().name).toBeUndefined();
  });
});

describe('the provider a create starts on', () => {
  afterEach(() => {
    receiveIdProviderNames(ok([]));
  });

  it('is the only one there is', () => {
    receiveIdProviderNames(ok([{ key: 'store', displayName: 'Store', mode: 'LOCAL' }]));

    openGroupEditor({ mode: 'create' });

    expect($groupEditor.get().form.idProvider).toBe('store');
  });

  // The system store is offered too: `group:system:administrators` is a group like any other.
  it('is none while there are several to choose from', () => {
    receiveIdProviderNames(
      ok([
        { key: 'system', displayName: 'System', mode: 'LOCAL' },
        { key: 'store', displayName: 'Store', mode: 'LOCAL' },
      ]),
    );

    openGroupEditor({ mode: 'create' });

    expect($groupEditor.get().form.idProvider).toBe('');
  });

  it('is the only one that keeps its groups in XP', () => {
    receiveIdProviderNames(
      ok([
        { key: 'oidc', displayName: 'Single sign-on', mode: 'MIXED' },
        { key: 'adfs', displayName: 'Federation', mode: 'EXTERNAL' },
        { key: 'gone', displayName: 'Uninstalled', mode: 'UNAVAILABLE' },
      ]),
    );

    expect($groupEditorProviders.get().map(({ key }) => key)).toEqual(['oidc']);

    openGroupEditor({ mode: 'create' });

    expect($groupEditor.get().form.idProvider).toBe('oidc');
  });
});

describe('the fields of a group a remote system owns', () => {
  afterEach(() => {
    receiveIdProviderNames(ok([]));
  });

  it('leave a remote group with a blank stored name free of errors, so a roles edit can save', () => {
    receiveIdProviderNames(ok([{ key: 'adfs', displayName: 'Federation', mode: 'EXTERNAL' }]));

    openGroupEditorAt({ ...MANAGERS, key: 'group:adfs:managers', displayName: ' ' }, 'roles');

    expect($groupEditorErrors.get()).toEqual({});
  });

  it('are validated again once the providers say the group is local', () => {
    openGroupEditorAt({ ...MANAGERS, displayName: ' ' }, 'roles');

    expect($groupEditorErrors.get()).toEqual({});

    receiveIdProviderNames(ok([{ key: 'store', displayName: 'Store', mode: 'LOCAL' }]));

    expect($groupEditorErrors.get().displayName).toBe('groups.dialog.displayNameRequired');
  });
});

describe('markGroupEditorDisplayNameVisited', () => {
  it('shows the error of a name derived from the display name', () => {
    openGroupEditor({ mode: 'create' });
    updateGroupEditorForm({ displayName: '.' });

    markGroupEditorDisplayNameVisited();

    expect($groupEditor.get().visited).toEqual(new Set(['displayName', 'name']));
  });

  it('leaves a typed name to its own field', () => {
    openGroupEditor({ mode: 'create' });
    updateGroupEditorForm({ name: 'typed' });

    markGroupEditorDisplayNameVisited();

    expect($groupEditor.get().visited).toEqual(new Set(['displayName']));
  });
});
