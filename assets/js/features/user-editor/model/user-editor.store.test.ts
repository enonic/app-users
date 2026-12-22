import { ok, okAsync } from 'neverthrow';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { receiveIdProviderNames, type User } from '../../../entities/principal';
import { requestUserEmailHolder } from '../../../entities/principal/api/users.api';
import {
  $userEditor,
  $userEditorErrors,
  $userEditorProviders,
  $userEditorServiceAccount,
  ADD_PUBLIC_KEY_VIEW,
  closeAddPublicKey,
  closeUserEditor,
  markUserEditorDisplayNameVisited,
  openAddPublicKey,
  openServiceAccountEditor,
  openServiceAccountEditorAt,
  openUserEditor,
  openUserEditorAt,
  setUserEditorDisplayName,
  setUserEditorEmail,
  setUserEditorIdProvider,
  updateUserEditorForm,
  userEmailCheck,
  userNameCheck,
} from './user-editor.store';

// Only the email question reaches the wire from here; everything else in the module stays real.
vi.mock('../../../entities/principal/api/users.api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../entities/principal/api/users.api')>()),
  requestUserEmailHolder: vi.fn(),
}));

const ALICE: User = {
  type: 'user',
  key: 'user:system:alice' as User['key'],
  displayName: 'Alice',
  login: 'alice',
  email: 'alice@example.com',
  idProvider: 'system',
  hasPassword: true,
};

afterEach(() => {
  closeUserEditor();
});

describe('openUserEditor', () => {
  it('opens the whole wizard at its first step', () => {
    openUserEditor({ mode: 'create' });

    const { open, layout, step } = $userEditor.get();

    expect({ open, layout, step }).toEqual({ open: true, layout: 'wizard', step: 'idProvider' });
  });

  it('derives the name from the display name until it is typed', () => {
    openUserEditor({ mode: 'create' });
    updateUserEditorForm({ displayName: 'Alice Anderson' });

    expect($userEditor.get().form.name).toBe('alice.anderson');
  });
});

describe('openUserEditorAt', () => {
  it('opens one step of an existing user, with the form seeded from it', () => {
    openUserEditorAt(ALICE, 'roles');

    const { open, mode, layout, step, form, saved, entity } = $userEditor.get();

    expect({ open, mode, layout, step }).toEqual({
      open: true,
      mode: 'edit',
      layout: 'step',
      step: 'roles',
    });
    expect(entity).toBe(ALICE);
    expect(form.name).toBe('alice');
    expect(saved).toEqual(form);
  });
});

describe('$userEditorErrors', () => {
  it('reports a taken name, and only once the local rules accept it', () => {
    openUserEditor({ mode: 'create' });
    updateUserEditorForm({ idProvider: 'system', displayName: 'Alice' });
    userNameCheck.receive('user:system:alice', true);

    expect($userEditorErrors.get().name).toBe('users.dialog.idTaken');

    updateUserEditorForm({ name: '' });

    expect($userEditorErrors.get().name).toBe('users.dialog.idRequired');
  });

  it('says nothing about a check that failed', () => {
    openUserEditor({ mode: 'create' });
    updateUserEditorForm({ idProvider: 'system', displayName: 'Alice' });
    userNameCheck.fail('user:system:alice');

    expect($userEditorErrors.get().name).toBeUndefined();
  });

  it('reports an email another user of the provider holds', () => {
    openUserEditor({ mode: 'create' });
    updateUserEditorForm({ idProvider: 'system', email: 'alice@example.com' });
    userEmailCheck.receive('email:system|alice@example.com', true);

    expect($userEditorErrors.get().email).toBe('users.dialog.emailTaken');
  });

  it('words a clash for the section that opened the dialog', () => {
    openServiceAccountEditor({ mode: 'create' });
    updateUserEditorForm({ displayName: 'Deploy bot', email: 'bot@example.com' });
    userNameCheck.receive('user:system:deploy.bot', true);
    userEmailCheck.receive('email:system|bot@example.com', true);

    expect($userEditorErrors.get()).toMatchObject({
      name: 'serviceAccounts.dialog.idTaken',
      email: 'serviceAccounts.dialog.emailTaken',
    });
  });
});

describe('the field setters', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('mark the field typed in visited, but not the name derived from it', () => {
    openUserEditor({ mode: 'create' });

    setUserEditorDisplayName('Alice Anderson');

    const { form, visited } = $userEditor.get();
    expect(form.name).toBe('alice.anderson');
    expect([...visited]).toEqual(['displayName']);
  });
});

describe('setUserEditorEmail', () => {
  const holder = vi.mocked(requestUserEmailHolder);

  beforeEach(() => {
    vi.useFakeTimers();
    holder.mockReset();
    holder.mockReturnValue(okAsync(undefined));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks the provider once the address settles, holding the later steps meanwhile', async () => {
    openUserEditor({ mode: 'create' });
    updateUserEditorForm({ idProvider: 'ldap' });

    setUserEditorEmail('alice@example.com');

    expect(userEmailCheck.$state.get()).toEqual({
      status: 'pending',
      key: 'email:ldap|alice@example.com',
    });

    await vi.runAllTimersAsync();

    expect(holder).toHaveBeenCalledWith('ldap', 'alice@example.com', expect.any(AbortSignal));
    expect(userEmailCheck.$state.get().status).toBe('available');
  });

  it('asks in an edit too, and leaves the user its own address', async () => {
    holder.mockReturnValue(okAsync(ALICE.key));
    openUserEditorAt(ALICE, 'general');

    setUserEditorEmail('Alice@Example.com', { immediate: true });
    await vi.runAllTimersAsync();

    expect(userEmailCheck.$state.get()).toEqual({
      status: 'available',
      key: 'email:system|alice@example.com',
    });
  });

  it('asks the new provider about an address already typed', async () => {
    openUserEditor({ mode: 'create' });
    updateUserEditorForm({ idProvider: 'ldap' });
    setUserEditorEmail('alice@example.com', { immediate: true });
    await vi.runAllTimersAsync();

    setUserEditorIdProvider('system');
    await vi.runAllTimersAsync();

    expect(holder.mock.calls.map(([provider]) => provider)).toEqual(['ldap', 'system']);
  });
});

describe('openServiceAccountEditor', () => {
  it('starts a create in the system store, and says the Service Accounts section opened it', () => {
    receiveIdProviderNames(ok([{ key: 'ldap', displayName: 'Corporate LDAP', mode: 'LOCAL' }]));

    openServiceAccountEditor({ mode: 'create' });

    expect($userEditorServiceAccount.get()).toBe(true);
    expect($userEditor.get().form.idProvider).toBe('system');
    expect($userEditor.get().step).toBe('general');
  });

  it('hands the dialog back to the Users section on its next open', () => {
    openServiceAccountEditorAt(ALICE, 'roles');

    expect($userEditorServiceAccount.get()).toBe(true);

    closeUserEditor();
    openUserEditor({ mode: 'create' });

    expect($userEditorServiceAccount.get()).toBe(false);
  });
});

describe('openAddPublicKey', () => {
  it('shows the public key form in place of the step, and returns to that step', () => {
    openServiceAccountEditorAt(ALICE, 'credentials');
    openAddPublicKey();

    expect($userEditor.get()).toMatchObject({ view: ADD_PUBLIC_KEY_VIEW, step: 'credentials' });

    closeAddPublicKey();

    expect($userEditor.get()).toMatchObject({ open: true, view: 'main', step: 'credentials' });
  });
});

describe('$userEditorProviders', () => {
  it('leaves the system store out, and defaults the form to the one provider left', () => {
    receiveIdProviderNames(
      ok([
        { key: 'system', displayName: 'System', mode: 'LOCAL' },
        { key: 'ldap', displayName: 'Corporate LDAP', mode: 'LOCAL' },
      ]),
    );

    expect($userEditorProviders.get().map(({ key }) => key)).toEqual(['ldap']);

    openUserEditor({ mode: 'create' });

    expect($userEditor.get().form.idProvider).toBe('ldap');
  });

  it('offers only a provider whose users XP owns, and defaults to it', () => {
    receiveIdProviderNames(
      ok([
        { key: 'ldap', displayName: 'Corporate LDAP', mode: 'LOCAL' },
        { key: 'oidc', displayName: 'Single sign-on', mode: 'MIXED' },
        { key: 'adfs', displayName: 'Federation', mode: 'EXTERNAL' },
        { key: 'gone', displayName: 'Uninstalled', mode: 'UNAVAILABLE' },
      ]),
    );

    expect($userEditorProviders.get().map(({ key }) => key)).toEqual(['ldap']);

    openUserEditor({ mode: 'create' });

    expect($userEditor.get().form.idProvider).toBe('ldap');
  });
});

describe('the fields of a user a remote system owns', () => {
  afterEach(() => {
    receiveIdProviderNames(ok([]));
  });

  it('are validated for a user whose provider keeps its users in XP', () => {
    receiveIdProviderNames(ok([{ key: 'system', displayName: 'System', mode: 'LOCAL' }]));

    openUserEditorAt({ ...ALICE, email: undefined }, 'roles');

    expect($userEditorErrors.get().email).toBe('users.dialog.emailRequired');
  });

  it('pass a stored email the client rule refuses, until it is changed', () => {
    receiveIdProviderNames(ok([{ key: 'system', displayName: 'System', mode: 'LOCAL' }]));

    openUserEditorAt({ ...ALICE, email: '<a@b.c>' }, 'roles');

    expect($userEditorErrors.get().email).toBeUndefined();

    updateUserEditorForm({ email: '<b@b.c>' });

    expect($userEditorErrors.get().email).toBe('users.dialog.emailInvalid');
  });

  it('are left alone under MIXED too, where the users are the remote system’s', () => {
    openUserEditorAt(
      { ...ALICE, key: 'user:ldap:alice' as User['key'], email: undefined },
      'roles',
    );
    receiveIdProviderNames(ok([{ key: 'ldap', displayName: 'Corporate LDAP', mode: 'MIXED' }]));

    expect($userEditorErrors.get()).toEqual({});
  });

  it('leaves a remote user with no email free of errors, so a membership edit can save', () => {
    receiveIdProviderNames(ok([{ key: 'ldap', displayName: 'Corporate LDAP', mode: 'EXTERNAL' }]));

    openUserEditorAt(
      { ...ALICE, key: 'user:ldap:alice' as User['key'], email: undefined },
      'roles',
    );

    expect($userEditorErrors.get()).toEqual({});
  });

  it('validates the fields again once the providers say the user is local', () => {
    openUserEditorAt({ ...ALICE, email: undefined }, 'roles');

    expect($userEditorErrors.get()).toEqual({});

    receiveIdProviderNames(ok([{ key: 'system', displayName: 'System', mode: 'LOCAL' }]));

    expect($userEditorErrors.get().email).toBe('users.dialog.emailRequired');
  });
});

describe('markUserEditorDisplayNameVisited', () => {
  it('shows the error of a name derived from the display name', () => {
    openUserEditor({ mode: 'create' });
    updateUserEditorForm({ displayName: '.' });

    markUserEditorDisplayNameVisited();

    expect($userEditor.get().visited).toEqual(new Set(['displayName', 'name']));
  });

  it('leaves a typed name to its own field', () => {
    openUserEditor({ mode: 'create' });
    updateUserEditorForm({ name: 'typed' });

    markUserEditorDisplayNameVisited();

    expect($userEditor.get().visited).toEqual(new Set(['displayName']));
  });
});
