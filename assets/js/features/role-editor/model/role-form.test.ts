import { describe, expect, it } from 'vite-plus/test';

import type { PrincipalRef, Role } from '../../../entities/principal';
import {
  ROLE_FORM_FIELDS,
  initialRoleForm,
  nextRoleForm,
  roleMembersOf,
  sameRoleForm,
  validateRoleForm,
  withRoleMembersOf,
  type RoleForm,
} from './role-form';

const role: Role = {
  type: 'role',
  key: 'role:store.manager',
  displayName: 'Store Manager',
  description: 'Runs the shop',
};

const members = [{ key: 'user:system:alice', type: 'user', displayName: 'Alice' }] as const;

function form(overrides: Partial<RoleForm> = {}): RoleForm {
  return {
    name: 'store.manager',
    displayName: 'Store Manager',
    description: '',
    members: [],
    ...overrides,
  };
}

describe('initialRoleForm', () => {
  it('starts empty for a new role', () => {
    expect(initialRoleForm({ mode: 'create' })).toEqual({
      name: '',
      displayName: '',
      description: '',
      members: [],
    });
  });

  it('takes the name off the key, not off the display name', () => {
    expect(initialRoleForm({ mode: 'edit', entity: role }).name).toBe('store.manager');
  });

  it('keeps the dots a role name is made of', () => {
    const entity = { ...role, key: 'role:cms.project.intranet.owner' } as Role;

    expect(initialRoleForm({ mode: 'edit', entity }).name).toBe('cms.project.intranet.owner');
  });

  it('takes the members it is handed, which the list row does not carry', () => {
    expect(initialRoleForm({ mode: 'edit', entity: role }, members).members).toEqual(members);
  });

  it('starts with no members while they are still being loaded', () => {
    expect(initialRoleForm({ mode: 'edit', entity: role }).members).toEqual([]);
  });

  it('reads a missing description as an empty field', () => {
    expect(
      initialRoleForm({ mode: 'edit', entity: { ...role, description: undefined } }).description,
    ).toBe('');
  });
});

describe('nextRoleForm', () => {
  const previous = form();

  it('lets the name follow the display name while the user has not touched it', () => {
    const next = { ...previous, displayName: 'Store Floor Manager' };

    expect(nextRoleForm(previous, next, { mode: 'create' }).name).toBe('store.floor.manager');
  });

  it('keeps a typed name exactly as typed, in the same edit that reports it', () => {
    const next = { ...previous, name: 's' };

    expect(nextRoleForm(previous, next, { mode: 'create' })).toEqual({
      ...next,
      nameEdited: true,
    });
  });

  it('stops deriving once the name is the user’s', () => {
    const next = { ...previous, displayName: 'Something Else', nameEdited: true };

    expect(nextRoleForm(previous, next, { mode: 'create' }).name).toBe('store.manager');
  });

  it('never derives while editing, where the name is fixed', () => {
    const next = { ...previous, displayName: 'Renamed' };

    expect(nextRoleForm(previous, next, { mode: 'edit' }).name).toBe('store.manager');
  });

  it('leaves the other fields alone', () => {
    const next = { ...previous, description: 'Runs the shop', nameEdited: true };

    expect(nextRoleForm(previous, next, { mode: 'create' }).description).toBe('Runs the shop');
  });
});

describe('sameRoleForm', () => {
  const su = { key: 'user:system:su', type: 'user', displayName: 'Super User' } as PrincipalRef;
  const jane = { key: 'user:system:jane', type: 'user', displayName: 'Jane' } as PrincipalRef;

  it('reports an untouched form as unchanged', () => {
    expect(sameRoleForm(form(), form())).toBe(true);
  });

  it('sees a renamed role', () => {
    expect(sameRoleForm(form(), form({ displayName: 'Shop Manager' }))).toBe(false);
  });

  it('sees a re-described role, and a cleared description too', () => {
    expect(sameRoleForm(form(), form({ description: 'Something else' }))).toBe(false);
    expect(sameRoleForm(form({ description: 'Runs the shop' }), form({ description: '' }))).toBe(
      false,
    );
  });

  // The command trims before sending, so a change that survives trimming is the only kind there is.
  it('ignores whitespace the save would trim away', () => {
    expect(sameRoleForm(form(), form({ displayName: '  Store Manager  ' }))).toBe(true);
  });

  it('sees a member added and a member removed', () => {
    expect(sameRoleForm(form({ members: [su] }), form({ members: [su, jane] }))).toBe(false);
    expect(sameRoleForm(form({ members: [su, jane] }), form({ members: [su] }))).toBe(false);
  });

  it('ignores the order members are held in, which is not part of the role', () => {
    expect(sameRoleForm(form({ members: [su, jane] }), form({ members: [jane, su] }))).toBe(true);
  });
});

describe('validateRoleForm', () => {
  it('passes a filled form', () => {
    expect(validateRoleForm(form(), 'create')).toEqual({});
  });

  it('requires a display name', () => {
    expect(validateRoleForm(form({ displayName: '  ' }), 'create')).toEqual({
      displayName: 'roles.dialog.displayNameRequired',
    });
  });

  it('requires a name while creating', () => {
    expect(validateRoleForm(form({ name: '' }), 'create')).toEqual({
      name: 'roles.dialog.idRequired',
    });
  });

  it('refuses a name carrying a character XP rejects', () => {
    expect(validateRoleForm(form({ name: 'store manager' }), 'create').name).toBe(
      'roles.dialog.idInvalid',
    );
    expect(validateRoleForm(form({ name: 'store:manager' }), 'create').name).toBe(
      'roles.dialog.idInvalid',
    );
  });

  it.each(['a#b', 'test@', 'иван', 'blåbær'])('refuses %s, which XP rejects', (name) => {
    expect(validateRoleForm(form({ name }), 'create').name).toBe('roles.dialog.idInvalid');
  });

  it.each(['.', '..', '_'])('refuses the reserved name %s with its own message', (name) => {
    expect(validateRoleForm(form({ name }), 'create').name).toBe('roles.dialog.idReserved');
  });

  it('accepts a name XP can store, once trimmed', () => {
    expect(
      validateRoleForm(form({ name: '  Store.Manager-1_x  ' }), 'create').name,
    ).toBeUndefined();
  });

  // Fixed once the role exists: the key is the name.
  it('says nothing about the name while editing', () => {
    expect(validateRoleForm(form({ name: '' }), 'edit')).toEqual({});
  });

  it('reports both fields at once rather than one at a time', () => {
    expect(validateRoleForm(form({ name: '', displayName: '' }), 'create')).toEqual({
      name: 'roles.dialog.idRequired',
      displayName: 'roles.dialog.displayNameRequired',
    });
  });
});

describe('roleMembersOf', () => {
  const mixed: PrincipalRef[] = [
    { key: 'user:system:alice', type: 'user', displayName: 'Alice' },
    { key: 'group:system:staff', type: 'group', displayName: 'Staff' },
  ];

  it('keeps the members of one kind', () => {
    expect(roleMembersOf(mixed, 'group')).toEqual([mixed[1]]);
  });
});

describe('withRoleMembersOf', () => {
  const alice: PrincipalRef = { key: 'user:system:alice', type: 'user', displayName: 'Alice' };
  const bob: PrincipalRef = { key: 'user:system:bob', type: 'user', displayName: 'Bob' };
  const staff: PrincipalRef = { key: 'group:system:staff', type: 'group', displayName: 'Staff' };

  it('replaces its own kind and keeps the other', () => {
    expect(withRoleMembersOf([alice, staff], 'user', [bob])).toEqual([staff, bob]);
  });

  it('drops its own kind when nothing is picked', () => {
    expect(withRoleMembersOf([alice, staff], 'user', [])).toEqual([staff]);
  });
});

describe('ROLE_FORM_FIELDS', () => {
  it('names every field the validator can complain about', () => {
    const invalid = validateRoleForm(form({ name: '', displayName: '' }), 'create');

    expect(Object.keys(invalid).length).toBeGreaterThan(0);
    expect(Object.keys(invalid).every((field) => ROLE_FORM_FIELDS.includes(field as never))).toBe(
      true,
    );
  });
});

describe('validateRoleForm, for the reserved namespaces', () => {
  it.each(['system.custom', 'cms.project.next.owner', 'CMS.custom', 'System.X'])(
    'refuses %s to a caller without the administrator role',
    (name) => {
      expect(validateRoleForm(form({ name }), 'create').name).toBe(
        'roles.dialog.idReservedNamespace',
      );
    },
  );

  it('lets an administrator create a role in a reserved namespace', () => {
    expect(
      validateRoleForm(form({ name: 'cms.custom' }), 'create', { administrator: true }).name,
    ).toBeUndefined();
  });

  it.each(['systematic', 'cmsx', 'my.system.role'])(
    'passes %s, which only looks like one',
    (name) => {
      expect(validateRoleForm(form({ name }), 'create').name).toBeUndefined();
    },
  );

  it('says nothing while editing a role that is in one', () => {
    expect(validateRoleForm(form({ name: 'system.admin' }), 'edit').name).toBeUndefined();
  });
});
