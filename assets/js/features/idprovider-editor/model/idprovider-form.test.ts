import { describe, expect, it } from 'vite-plus/test';

import type { IdProvider, IdProviderPermission, PrincipalRef } from '../../../entities/principal';
import {
  offeredApplications,
  standardBindingWarning,
  initialIdProviderForm,
  isSystemIdProvider,
  mergePermissions,
  nextIdProviderForm,
  pinnedPermissions,
  sameIdProviderForm,
  validateIdProviderForm,
  withPermissionAccess,
  withPermissionPrincipals,
  type IdProviderForm,
} from './idprovider-form';

const provider: IdProvider = {
  key: 'ldap',
  displayName: 'Company directory',
  mode: 'LOCAL',
  description: 'Everyone on staff',
  application: { key: 'com.example.ldap', displayName: 'LDAP login' },
  users: { total: 12 },
  groups: { total: 3 },
};

const admins: PrincipalRef = {
  type: 'role',
  key: 'role:system.admin',
  displayName: 'Administrator',
};

const editors: PrincipalRef = {
  type: 'group',
  key: 'group:system:editors',
  displayName: 'Editors',
};

function form(overrides: Partial<IdProviderForm> = {}): IdProviderForm {
  return {
    name: 'ldap',
    displayName: 'Company directory',
    description: '',
    application: 'com.example.ldap',
    permissions: [{ principal: admins, access: 'ADMINISTRATOR' }],
    ...overrides,
  };
}

describe('initialIdProviderForm', () => {
  it('starts empty for a new provider', () => {
    expect(initialIdProviderForm({ mode: 'create' })).toEqual({
      name: '',
      displayName: '',
      description: '',
      application: '',
      permissions: [],
    });
  });

  it('takes the name from the key, which is the provider id itself', () => {
    expect(initialIdProviderForm({ mode: 'edit', entity: provider }).name).toBe('ldap');
  });

  it('takes the bound application by key, not by name', () => {
    expect(initialIdProviderForm({ mode: 'edit', entity: provider }).application).toBe(
      'com.example.ldap',
    );
  });

  it('reads an unbound provider as bound to nothing', () => {
    const unbound = initialIdProviderForm({
      mode: 'edit',
      entity: { ...provider, application: undefined },
    });

    expect(unbound.application).toBe('');
  });
});

describe('nextIdProviderForm', () => {
  const previous = form();

  it('lets the name follow the display name while the user has not touched it', () => {
    const next = { ...previous, displayName: 'Company Directory EU' };

    expect(nextIdProviderForm(previous, next, { mode: 'create' }).name).toBe(
      'company-directory-eu',
    );
  });

  it('turns a dot in the display name into a dash rather than suggest a dotted name', () => {
    const next = { ...previous, displayName: 'Corp.Directory' };

    expect(nextIdProviderForm(previous, next, { mode: 'create' }).name).toBe('corp-directory');
  });

  it('keeps a typed name exactly as typed, in the same edit that reports it', () => {
    const next = { ...previous, name: 'l' };

    expect(nextIdProviderForm(previous, next, { mode: 'create' })).toEqual({
      ...next,
      nameEdited: true,
    });
  });

  it('stops deriving once the name has been taken over', () => {
    const taken = { ...previous, nameEdited: true };
    const next = { ...taken, displayName: 'Renamed' };

    expect(nextIdProviderForm(taken, next, { mode: 'create' }).name).toBe('ldap');
  });

  it('forgets the configuration applied for another application once the binding changes', () => {
    const configured = {
      ...previous,
      config: [{ name: 'a', type: 'String' as const, values: [] }],
    };
    const next = { ...configured, application: 'com.example.oidc' };

    expect(nextIdProviderForm(configured, next, { mode: 'edit' }).config).toBeUndefined();
  });

  it('keeps the configuration while the binding stays', () => {
    const config = [{ name: 'a', type: 'String' as const, values: [] }];
    const next = { ...previous, displayName: 'Renamed', config };

    expect(nextIdProviderForm(previous, next, { mode: 'edit' }).config).toBe(config);
  });

  it('never derives while editing, where the field is locked', () => {
    const next = { ...previous, displayName: 'Renamed' };

    expect(nextIdProviderForm(previous, next, { mode: 'edit' }).name).toBe('ldap');
  });
});

describe('validateIdProviderForm', () => {
  it('passes a filled form', () => {
    expect(validateIdProviderForm(form(), 'create')).toEqual({});
  });

  it('requires a display name', () => {
    expect(validateIdProviderForm(form({ displayName: ' ' }), 'create').displayName).toBe(
      'idProviders.dialog.displayNameRequired',
    );
  });

  it('requires a name while creating', () => {
    expect(validateIdProviderForm(form({ name: '' }), 'create').name).toBe(
      'idProviders.dialog.idRequired',
    );
  });

  it('refuses a name carrying a character XP rejects', () => {
    expect(validateIdProviderForm(form({ name: 'company directory' }), 'create').name).toBe(
      'idProviders.dialog.idInvalid',
    );
  });

  it.each(['a#b', 'test@', 'иван', 'blåbær', 'corp.eu'])('refuses %s, which XP rejects', (name) => {
    expect(validateIdProviderForm(form({ name }), 'create').name).toBe(
      'idProviders.dialog.idInvalid',
    );
  });

  it.each(['.', '..', '_', 'Roles'])(
    'refuses the reserved name %s with its own message',
    (name) => {
      expect(validateIdProviderForm(form({ name }), 'create').name).toBe(
        'idProviders.dialog.idReserved',
      );
    },
  );

  it('accepts a name XP can store, once trimmed', () => {
    expect(
      validateIdProviderForm(form({ name: '  Store-Manager-1_x  ' }), 'create').name,
    ).toBeUndefined();
  });

  it('says nothing about the name while editing, where it is locked', () => {
    expect(validateIdProviderForm(form({ name: '' }), 'edit').name).toBeUndefined();
  });

  it('keeps an existing provider with a dot in its key editable', () => {
    expect(validateIdProviderForm(form({ name: 'corp.eu' }), 'edit')).toEqual({});
  });

  it('asks for no application: a provider serving no login is legitimate', () => {
    expect(validateIdProviderForm(form({ application: '' }), 'create')).toEqual({});
  });

  it('refuses a provider nobody may reach', () => {
    expect(validateIdProviderForm(form({ permissions: [] }), 'edit').permissions).toBe(
      'idProviders.dialog.permissionsRequired',
    );
  });
});

describe('isSystemIdProvider', () => {
  it('recognises the provider the platform owns', () => {
    expect(isSystemIdProvider('system')).toBe(true);
  });

  it('leaves every other provider alone', () => {
    expect(isSystemIdProvider('ldap')).toBe(false);
  });
});

describe('withPermissionPrincipals', () => {
  it('grants a newly picked principal what app-users grants it', () => {
    expect(withPermissionPrincipals([], [admins])).toEqual([
      { principal: admins, access: 'CREATE_USERS' },
    ]);
  });

  it('keeps the access of a principal that was already there', () => {
    const current: IdProviderPermission[] = [{ principal: admins, access: 'ADMINISTRATOR' }];

    expect(withPermissionPrincipals(current, [admins, editors])).toEqual([
      { principal: admins, access: 'ADMINISTRATOR' },
      { principal: editors, access: 'CREATE_USERS' },
    ]);
  });

  it('drops an entry the picker no longer carries', () => {
    const current: IdProviderPermission[] = [
      { principal: admins, access: 'READ' },
      { principal: editors, access: 'READ' },
    ];

    expect(withPermissionPrincipals(current, [editors])).toEqual([
      { principal: editors, access: 'READ' },
    ]);
  });

  it('follows the order the picker hands over', () => {
    const current: IdProviderPermission[] = [
      { principal: admins, access: 'READ' },
      { principal: editors, access: 'READ' },
    ];

    expect(
      withPermissionPrincipals(current, [editors, admins]).map(({ principal }) => principal.key),
    ).toEqual(['group:system:editors', 'role:system.admin']);
  });
});

describe('pinnedPermissions', () => {
  const defaults = new Set(['role:system.admin', 'role:system.authenticated']);

  it('pins a seeded entry the list carries', () => {
    const current: IdProviderPermission[] = [
      { principal: admins, access: 'ADMINISTRATOR' },
      { principal: editors, access: 'READ' },
    ];

    expect([...pinnedPermissions(current, defaults)]).toEqual(['role:system.admin']);
  });

  it('pins nothing for a seeded principal the provider does not carry, which stays addable', () => {
    const current: IdProviderPermission[] = [{ principal: editors, access: 'READ' }];

    expect(pinnedPermissions(current, defaults).size).toBe(0);
  });

  it('pins nothing while the defaults have not arrived', () => {
    const current: IdProviderPermission[] = [{ principal: admins, access: 'ADMINISTRATOR' }];

    expect(pinnedPermissions(current, new Set()).size).toBe(0);
  });
});

describe('mergePermissions', () => {
  it('keeps what was picked while the read was in flight, after what was loaded', () => {
    const loaded: IdProviderPermission[] = [{ principal: admins, access: 'ADMINISTRATOR' }];
    const edited: IdProviderPermission[] = [{ principal: editors, access: 'READ' }];

    expect(mergePermissions(loaded, edited)).toEqual([...loaded, ...edited]);
  });

  it('lets the loaded access win for a principal on both sides', () => {
    const loaded: IdProviderPermission[] = [{ principal: admins, access: 'ADMINISTRATOR' }];
    const edited: IdProviderPermission[] = [{ principal: admins, access: 'READ' }];

    expect(mergePermissions(loaded, edited)).toEqual(loaded);
  });
});

describe('withPermissionAccess', () => {
  it('changes one entry and leaves the rest alone', () => {
    const current: IdProviderPermission[] = [
      { principal: admins, access: 'READ' },
      { principal: editors, access: 'READ' },
    ];

    expect(withPermissionAccess(current, 'role:system.admin', 'ADMINISTRATOR')).toEqual([
      { principal: admins, access: 'ADMINISTRATOR' },
      { principal: editors, access: 'READ' },
    ]);
  });

  it('ignores a key the list does not carry', () => {
    const current: IdProviderPermission[] = [{ principal: admins, access: 'READ' }];

    expect(withPermissionAccess(current, 'user:system:su', 'ADMINISTRATOR')).toEqual(current);
  });
});

describe('sameIdProviderForm', () => {
  it('reports a form nobody has touched as unchanged', () => {
    expect(sameIdProviderForm(form(), form())).toBe(true);
  });

  it('ignores the whitespace the command trims off anyway', () => {
    expect(sameIdProviderForm(form(), form({ displayName: '  Company directory  ' }))).toBe(true);
  });

  it('sees the binding change, including one removed', () => {
    expect(sameIdProviderForm(form(), form({ application: 'com.example.oidc' }))).toBe(false);
    expect(sameIdProviderForm(form(), form({ application: '' }))).toBe(false);
  });

  it('sees a configuration applied, and one applied again unchanged as the same', () => {
    const config = [{ name: 'clientId', type: 'String' as const, values: [{ v: 'x' }] }];

    expect(sameIdProviderForm(form(), form({ config }))).toBe(false);
    expect(sameIdProviderForm(form({ config }), form({ config: [...config] }))).toBe(true);
  });

  it('sees a principal added and a principal removed', () => {
    expect(
      sameIdProviderForm(
        form(),
        form({
          permissions: [
            { principal: admins, access: 'ADMINISTRATOR' },
            { principal: editors, access: 'READ' },
          ],
        }),
      ),
    ).toBe(false);
    expect(sameIdProviderForm(form(), form({ permissions: [] }))).toBe(false);
  });

  // The edit that moves no entry: narrowing somebody who is already on the list.
  it('sees an access level narrowed', () => {
    expect(
      sameIdProviderForm(form(), form({ permissions: [{ principal: admins, access: 'READ' }] })),
    ).toBe(false);
  });

  it('ignores the order the permissions happen to be in', () => {
    const saved = form({
      permissions: [
        { principal: admins, access: 'ADMINISTRATOR' },
        { principal: editors, access: 'READ' },
      ],
    });
    const edited = form({
      permissions: [
        { principal: editors, access: 'READ' },
        { principal: admins, access: 'ADMINISTRATOR' },
      ],
    });

    expect(sameIdProviderForm(saved, edited)).toBe(true);
  });
});

describe('offeredApplications', () => {
  const standard = { key: 'com.enonic.xp.app.standardidprovider' };
  const oidc = { key: 'com.enonic.app.oidc' };

  it('leaves the standard application out for a new provider', () => {
    expect(offeredApplications([standard, oidc], undefined)).toEqual([oidc]);
  });

  it('leaves it out for an existing provider other than the system one', () => {
    expect(offeredApplications([standard, oidc], 'intranet')).toEqual([oidc]);
  });

  it('keeps it for the system provider', () => {
    expect(offeredApplications([standard, oidc], 'system')).toEqual([standard, oidc]);
  });
});

describe('standardBindingWarning', () => {
  it('warns while a provider other than the system one holds the standard binding', () => {
    expect(standardBindingWarning('intranet', 'com.enonic.xp.app.standardidprovider')).toBe(
      'idProviders.dialog.standardBindingKept',
    );
  });

  it.each([
    { provider: 'system', application: 'com.enonic.xp.app.standardidprovider' },
    { provider: 'intranet', application: 'com.enonic.app.oidc' },
    { provider: 'intranet', application: '' },
    { provider: undefined, application: 'com.enonic.xp.app.standardidprovider' },
  ])('says nothing for $provider bound to "$application"', ({ provider, application }) => {
    expect(standardBindingWarning(provider, application)).toBeUndefined();
  });
});
