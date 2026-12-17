import {
  createIdProvider,
  deleteIdProviders,
  getIdProvider,
  updateIdProvider,
} from '/lib/idprovider';
import {
  findPrincipals,
  getIdProviders,
  type Group,
  hasRole,
  type IdProvider,
  type User,
} from '/lib/xp/auth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  configOf,
  countPrincipals,
  createIdProvider as createProvider,
  deleteIdProviders as deleteProviders,
  getIdProvider as readProvider,
  listIdProviders,
  listPrincipals,
  principalSetOf,
  updateIdProvider as updateProvider,
} from './id-provider.source';

function provider(
  key: string,
  displayName: string,
  overrides: Partial<IdProvider> = {},
): IdProvider {
  return { key, displayName, ...overrides };
}

function user(key: string, displayName: string): User {
  return {
    type: 'user',
    key: key as User['key'],
    displayName,
    login: displayName,
    idProvider: 'system',
    hasPassword: true,
  };
}

function group(key: string, displayName: string): Group {
  return {
    type: 'group',
    key: key as Group['key'],
    displayName,
    modifiedTime: '2026-08-01T10:00:00Z',
  };
}

function found(hits: (User | Group)[], total = hits.length) {
  return { total, count: hits.length, hits };
}

// An administrator unless a test says otherwise: what only one may do has its own describe below.
beforeEach(() => {
  vi.mocked(hasRole).mockReturnValue(true);
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('listIdProviders', () => {
  it('sorts by display name, ignoring case', () => {
    vi.mocked(getIdProviders).mockReturnValue([
      provider('c', 'company directory'),
      provider('a', 'Archive'),
      provider('b', 'Backup'),
    ]);

    expect(listIdProviders().map(({ key }) => key)).toEqual(['a', 'b', 'c']);
  });

  it('falls back to the key for a provider with no display name', () => {
    const nameless = { key: 'partners' } as unknown as IdProvider;
    vi.mocked(getIdProviders).mockReturnValue([provider('zulu', 'Zulu'), nameless]);

    expect(listIdProviders().map(({ key }) => key)).toEqual(['partners', 'zulu']);
  });

  it('answers an empty list on an instance with no providers', () => {
    vi.mocked(getIdProviders).mockReturnValue([]);

    expect(listIdProviders()).toEqual([]);
  });
});

describe('getIdProvider', () => {
  // A create leaves the index the list reads stale; the get is what answers for a row just written.
  it('reads the one provider by key, not off the list', () => {
    vi.mocked(getIdProvider).mockReturnValue({
      key: 'intranet',
      displayName: 'Intranet',
      idProviderConfig: { applicationKey: 'com.example.oidc', config: [] },
    });

    expect(readProvider('intranet')).toEqual({
      key: 'intranet',
      displayName: 'Intranet',
      description: undefined,
      idProviderConfig: { applicationKey: 'com.example.oidc' },
    });
    expect(vi.mocked(getIdProvider)).toHaveBeenCalledWith({ idProvider: 'intranet' });
    expect(vi.mocked(getIdProviders)).not.toHaveBeenCalled();
  });

  it('answers null for a key nothing answers to', () => {
    vi.mocked(getIdProvider).mockReturnValue(null);

    expect(readProvider('gone')).toBeNull();
  });
});

describe('principalSetOf', () => {
  it('carries the provider and the kind, so the container costs nothing to resolve', () => {
    expect(principalSetOf('system', 'user')).toEqual({ idProvider: 'system', type: 'user' });
  });

  it('carries a search trimmed, and no search at all for a blank', () => {
    expect(principalSetOf('system', 'user', '  alice ')).toEqual({
      idProvider: 'system',
      type: 'user',
      search: 'alice',
    });
    expect(principalSetOf('system', 'user', '  ')).toEqual({ idProvider: 'system', type: 'user' });
  });

  it('runs no search of its own', () => {
    principalSetOf('system', 'user');

    expect(vi.mocked(findPrincipals)).not.toHaveBeenCalled();
  });
});

describe('countPrincipals', () => {
  it('asks the search for the total and no rows at all', () => {
    vi.mocked(findPrincipals).mockReturnValue(found([], 4213));

    expect(countPrincipals({ idProvider: 'ldap', type: 'user' })).toBe(4213);
    expect(vi.mocked(findPrincipals)).toHaveBeenCalledWith({
      type: 'user',
      idProvider: 'ldap',
      count: 0,
    });
  });

  it('answers zero for a provider holding none of that kind', () => {
    vi.mocked(findPrincipals).mockReturnValue(found([], 0));

    expect(countPrincipals({ idProvider: 'partners', type: 'group' })).toBe(0);
  });

  // The Users filter shows how many of a provider's users a search would reveal, so the count has to be
  // narrowed by the same text as the list.
  it('narrows the count by the search the set carries', () => {
    vi.mocked(findPrincipals).mockReturnValue(found([], 12));

    expect(countPrincipals({ idProvider: 'ldap', type: 'user', search: 'alice' })).toBe(12);
    expect(vi.mocked(findPrincipals)).toHaveBeenCalledWith({
      type: 'user',
      idProvider: 'ldap',
      count: 0,
      searchText: 'alice',
    });
  });
});

describe('listPrincipals', () => {
  it('asks for the page of the kind the caller named', () => {
    vi.mocked(findPrincipals).mockReturnValue(found([]));

    listPrincipals({ idProvider: 'system', type: 'group' }, 100, 50);

    expect(vi.mocked(findPrincipals)).toHaveBeenCalledWith({
      type: 'group',
      idProvider: 'system',
      start: 100,
      count: 50,
    });
  });

  // ! Kept in the order the search answered: sorting a page would order that page alone, and the next
  // ! one would restart below it.
  it('reduces each principal to the three fields a row shows, leaving the order alone', () => {
    vi.mocked(findPrincipals).mockReturnValue(
      found([user('user:system:zoe', 'Zoe'), group('group:system:admins', 'Administrators')]),
    );

    expect(listPrincipals({ idProvider: 'system', type: 'user' }, 0, -1)).toEqual([
      { key: 'user:system:zoe', type: 'user', displayName: 'Zoe' },
      { key: 'group:system:admins', type: 'group', displayName: 'Administrators' },
    ]);
  });

  it('falls back to the name from the key when a principal carries no display name', () => {
    const nameless = { type: 'user', key: 'user:system:ghost' } as unknown as User;
    vi.mocked(findPrincipals).mockReturnValue(found([nameless]));

    expect(listPrincipals({ idProvider: 'system', type: 'user' }, 0, -1)[0]?.displayName).toBe(
      'ghost',
    );
  });
});

describe('createIdProvider', () => {
  it('binds the provider to the application it names, with an empty configuration', () => {
    vi.mocked(createIdProvider).mockReturnValue({
      key: 'intranet',
      displayName: 'Intranet',
      idProviderConfig: { applicationKey: 'com.enonic.app.oidc', config: [] },
    });

    const written = createProvider('intranet', {
      displayName: 'Intranet',
      application: 'com.enonic.app.oidc',
      permissions: [{ principal: 'role:system.admin', access: 'ADMINISTRATOR' }],
    });

    expect(vi.mocked(createIdProvider)).toHaveBeenCalledWith({
      key: 'intranet',
      displayName: 'Intranet',
      description: undefined,
      idProviderConfig: { applicationKey: 'com.enonic.app.oidc', config: [] },
      permissions: [{ principal: 'role:system.admin', access: 'ADMINISTRATOR' }],
    });
    expect(written.idProviderConfig).toEqual({ applicationKey: 'com.enonic.app.oidc' });
  });

  it('binds the provider with the configuration given', () => {
    const config = [{ name: 'clientId', type: 'String', values: [{ v: 'intranet' }] }];
    vi.mocked(createIdProvider).mockReturnValue({ key: 'intranet', displayName: 'Intranet' });

    createProvider('intranet', {
      displayName: 'Intranet',
      application: 'com.enonic.app.oidc',
      config,
      permissions: [],
    });

    expect(vi.mocked(createIdProvider).mock.calls[0]?.[0].idProviderConfig).toEqual({
      applicationKey: 'com.enonic.app.oidc',
      config,
    });
  });

  it('leaves a provider bound to nothing when no application is named', () => {
    vi.mocked(createIdProvider).mockReturnValue({ key: 'intranet', displayName: 'Intranet' });

    createProvider('intranet', { displayName: 'Intranet', permissions: [] });

    expect(vi.mocked(createIdProvider).mock.calls[0]?.[0].idProviderConfig).toBeUndefined();
  });

  it('fails loudly when the platform answered with nothing', () => {
    vi.mocked(createIdProvider).mockReturnValue(null);

    expect(() =>
      createProvider('intranet', { displayName: 'Intranet', permissions: [] }),
    ).toThrow();
  });
});

describe('updateIdProvider', () => {
  const stored = {
    key: 'intranet',
    displayName: 'Intranet',
    idProviderConfig: {
      applicationKey: 'com.enonic.app.oidc',
      config: [{ name: 'clientId', type: 'String', values: [{ v: 'settings' }] }],
    },
  };

  // ! An edit that never opened the configuration must not throw away what configured the login.
  it('keeps the stored configuration when the application is unchanged', () => {
    vi.mocked(getIdProvider).mockReturnValue(stored);
    vi.mocked(updateIdProvider).mockReturnValue(stored);

    updateProvider('intranet', {
      displayName: 'Intranet renamed',
      application: 'com.enonic.app.oidc',
      permissions: [],
    });

    expect(vi.mocked(updateIdProvider).mock.calls[0]?.[0].idProviderConfig).toEqual(
      stored.idProviderConfig,
    );
  });

  it('writes the configuration given in place of the stored one, without reading it', () => {
    const config = [{ name: 'clientId', type: 'String', values: [{ v: 'portal' }] }];
    vi.mocked(updateIdProvider).mockReturnValue(stored);

    updateProvider('intranet', {
      displayName: 'Intranet',
      application: 'com.enonic.app.oidc',
      config,
      permissions: [],
    });

    expect(vi.mocked(updateIdProvider).mock.calls[0]?.[0].idProviderConfig).toEqual({
      applicationKey: 'com.enonic.app.oidc',
      config,
    });
    expect(vi.mocked(getIdProvider)).not.toHaveBeenCalled();
  });

  it('drops the configuration given when no application is named', () => {
    vi.mocked(updateIdProvider).mockReturnValue({ key: 'intranet', displayName: 'Intranet' });

    updateProvider('intranet', {
      displayName: 'Intranet',
      config: [{ name: 'clientId', type: 'String', values: [{ v: 'portal' }] }],
      permissions: [],
    });

    expect(vi.mocked(updateIdProvider).mock.calls[0]?.[0].idProviderConfig).toBeNull();
  });

  it('starts an empty configuration when the provider is bound to another application', () => {
    vi.mocked(getIdProvider).mockReturnValue(stored);
    vi.mocked(updateIdProvider).mockReturnValue(stored);

    updateProvider('intranet', {
      displayName: 'Intranet',
      application: 'com.enonic.app.saml',
      permissions: [],
    });

    expect(vi.mocked(updateIdProvider).mock.calls[0]?.[0].idProviderConfig).toEqual({
      applicationKey: 'com.enonic.app.saml',
      config: [],
    });
  });

  it('unbinds the provider when no application is named, without reading the stored one', () => {
    vi.mocked(updateIdProvider).mockReturnValue({ key: 'intranet', displayName: 'Intranet' });

    updateProvider('intranet', { displayName: 'Intranet', permissions: [] });

    expect(vi.mocked(updateIdProvider).mock.calls[0]?.[0].idProviderConfig).toBeNull();
    expect(vi.mocked(getIdProvider)).not.toHaveBeenCalled();
  });

  it('answers null for a key no provider answers to', () => {
    vi.mocked(updateIdProvider).mockReturnValue(null);

    expect(updateProvider('gone', { displayName: 'Gone', permissions: [] })).toBeNull();
  });
});

describe('configOf', () => {
  const binding = { key: 'com.enonic.app.oidc', displayName: 'OIDC', idProvider: 'intranet' };

  function callerHolds(...roles: string[]): void {
    vi.mocked(hasRole).mockImplementation((role) => roles.includes(role));
  }

  it('reads the typed configuration of the provider the binding belongs to', () => {
    callerHolds('role:system.admin');
    const config = [{ name: 'defaultGroups', type: 'Reference', values: [] }];
    vi.mocked(getIdProvider).mockReturnValue({
      key: 'intranet',
      displayName: 'Intranet',
      idProviderConfig: { applicationKey: 'com.enonic.app.oidc', config },
    });

    expect(configOf(binding)).toEqual(config);
    expect(vi.mocked(getIdProvider)).toHaveBeenCalledWith({ idProvider: 'intranet' });
  });

  // ! The tree holds the login's secrets, and only an administrator may write a provider.
  it.each([
    { caller: 'a user administrator', roles: ['role:system.user.admin'] },
    { caller: 'a caller that may only read', roles: ['role:system.user.app'] },
  ])('answers an empty tree to $caller, without reading the provider', ({ roles }) => {
    callerHolds(...roles);

    expect(configOf(binding)).toEqual([]);
    expect(vi.mocked(getIdProvider)).not.toHaveBeenCalled();
  });

  it('answers an empty tree for a provider that is gone', () => {
    callerHolds('role:system.admin');
    vi.mocked(getIdProvider).mockReturnValue(null);

    expect(configOf(binding)).toEqual([]);
  });
});

describe('deleteIdProviders', () => {
  it('passes the keys through and answers one outcome per key', () => {
    const outcomes = [
      { key: 'intranet', deleted: true },
      { key: 'system', deleted: false, reason: 'Cannot delete' },
    ];
    vi.mocked(deleteIdProviders).mockReturnValue(outcomes);

    expect(deleteProviders(['intranet', 'system'])).toEqual(outcomes);
    expect(vi.mocked(deleteIdProviders)).toHaveBeenCalledWith({
      idProviders: ['intranet', 'system'],
    });
  });
});

// ! enonic/xp#12615: whatever the provider's ACL grants, only `system.admin` manages a provider.
describe('managing a provider without the administrator role', () => {
  const input = { displayName: 'Intranet', permissions: [] };

  beforeEach(() => {
    vi.mocked(hasRole).mockImplementation((role) => role === 'role:system.user.admin');
  });

  it('refuses a create before reaching the platform', () => {
    expect(() => createProvider('intranet', input)).toThrow(
      '[intranet] id provider can only be managed by an administrator',
    );
    expect(vi.mocked(createIdProvider)).not.toHaveBeenCalled();
  });

  it('refuses an update before reading the stored configuration', () => {
    expect(() =>
      updateProvider('intranet', { ...input, application: 'com.enonic.app.oidc' }),
    ).toThrow('[intranet] id provider can only be managed by an administrator');
    expect(vi.mocked(getIdProvider)).not.toHaveBeenCalled();
    expect(vi.mocked(updateIdProvider)).not.toHaveBeenCalled();
  });

  it('answers a refusal per key to a delete, deleting nothing', () => {
    expect(deleteProviders(['intranet', 'partners'])).toEqual([
      {
        key: 'intranet',
        deleted: false,
        reason: '[intranet] id provider can only be managed by an administrator',
      },
      {
        key: 'partners',
        deleted: false,
        reason: '[partners] id provider can only be managed by an administrator',
      },
    ]);
    expect(vi.mocked(deleteIdProviders)).not.toHaveBeenCalled();
  });
});
