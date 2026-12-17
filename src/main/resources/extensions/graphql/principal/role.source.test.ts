import {
  addMembers,
  createRole as createRolePrincipal,
  findPrincipals,
  getMembers,
  getPrincipal,
  type Group,
  hasRole,
  modifyRole,
  removeMembers,
  type Role,
  type User,
} from '/lib/xp/auth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  createRole,
  getRole,
  listRoleMembers,
  listRoles,
  updateRole,
  type RoleChanges,
  type RoleInput,
} from './role.source';

function role(key: string, displayName: string, overrides: Partial<Role> = {}): Role {
  return {
    type: 'role',
    key: key as Role['key'],
    displayName,
    modifiedTime: '2026-08-01T10:00:00Z',
    ...overrides,
  };
}

function found(hits: Role[]) {
  return { total: hits.length, count: hits.length, hits };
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

// A member answers to its key as itself, unless a test stores it under another.
function member(key: string): User | Group {
  return key.startsWith('group:') ? group(key, key) : user(key, key);
}

// An administrator unless a test says otherwise: what only one may do has its own describe below.
beforeEach(() => {
  vi.mocked(hasRole).mockReturnValue(true);
  vi.mocked(getPrincipal).mockImplementation((key) =>
    key.startsWith('role:') ? null : member(key),
  );
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('listRoles', () => {
  it('asks for every role rather than the default first ten', () => {
    vi.mocked(findPrincipals).mockReturnValue(found([]));

    listRoles();

    expect(vi.mocked(findPrincipals)).toHaveBeenCalledWith({ type: 'role', count: -1 });
  });

  it('sorts by display name, ignoring case', () => {
    vi.mocked(findPrincipals).mockReturnValue(
      found([
        role('role:c', 'cms.admin'),
        role('role:a', 'Administrator'),
        role('role:b', 'browser'),
      ]),
    );

    expect(listRoles().map((found) => found.key)).toEqual(['role:a', 'role:b', 'role:c']);
  });

  it('sorts a role with no display name under the name from its key', () => {
    vi.mocked(findPrincipals).mockReturnValue(
      found([role('role:zulu', 'Zulu'), role('role:alpha', '')]),
    );

    expect(listRoles().map((found) => found.key)).toEqual(['role:alpha', 'role:zulu']);
  });

  it('drops a hit that is not a role, whatever the query asked for', () => {
    const hits = [role('role:a', 'Alpha'), user('user:system:su', 'Super User') as unknown as Role];
    vi.mocked(findPrincipals).mockReturnValue(found(hits));

    expect(listRoles().map((found) => found.key)).toEqual(['role:a']);
  });

  it('answers an empty list on an instance with no roles', () => {
    vi.mocked(findPrincipals).mockReturnValue(found([]));

    expect(listRoles()).toEqual([]);
  });
});

describe('getRole', () => {
  it('answers the role a key names', () => {
    const admin = role('role:system.admin', 'Administrator');
    vi.mocked(getPrincipal).mockReturnValue(admin);

    expect(getRole('role:system.admin')).toBe(admin);
    expect(vi.mocked(getPrincipal)).toHaveBeenCalledWith('role:system.admin');
  });

  it('answers null for a key naming no role, without asking', () => {
    expect(getRole('group:system:administrators')).toBeNull();
    expect(getRole('role:with:a:colon')).toBeNull();
    expect(getRole('')).toBeNull();
    expect(vi.mocked(getPrincipal)).not.toHaveBeenCalled();
  });

  // ! The panel would otherwise be served a group's members as a role's: getPrincipal answers for
  // ! whatever the key names, and a caller can pass anything.
  it('answers null when the key names something that is not a role', () => {
    vi.mocked(getPrincipal).mockReturnValue(group('group:system:ops', 'Ops'));

    expect(getRole('role:ops')).toBeNull();
  });

  it('answers null for a role nothing answers to', () => {
    vi.mocked(getPrincipal).mockReturnValue(null);

    expect(getRole('role:gone')).toBeNull();
  });

  // ! PrincipalKey.ofRole throws on an id ID_VALIDATOR rejects rather than returning nothing, and a key
  // ! the platform will not parse names no role.
  it('answers null when the platform refuses the key', () => {
    vi.mocked(getPrincipal).mockImplementation(() => {
      throw new Error('Invalid role key');
    });

    expect(getRole('role:not valid')).toBeNull();
  });
});

describe('listRoleMembers', () => {
  it('reduces a member to the three fields a membership list shows', () => {
    vi.mocked(getMembers).mockReturnValue([user('user:system:su', 'Super User')]);

    expect(listRoleMembers('role:system.admin')).toEqual([
      { key: 'user:system:su', type: 'user', displayName: 'Super User' },
    ]);
  });

  it('reads the members of the role it was asked for', () => {
    vi.mocked(getMembers).mockReturnValue([]);

    listRoleMembers('role:cms.admin');

    expect(vi.mocked(getMembers)).toHaveBeenCalledWith('role:cms.admin');
  });

  it('keeps users and groups in one list, sorted by display name', () => {
    vi.mocked(getMembers).mockReturnValue([
      group('group:system:administrators', 'Administrators'),
      user('user:system:su', 'Super User'),
      group('group:system:contributors', 'contributors'),
    ]);

    expect(listRoleMembers('role:system.admin').map((member) => member.displayName)).toEqual([
      'Administrators',
      'contributors',
      'Super User',
    ]);
  });

  it('falls back to the name from the key for a member with no display name', () => {
    const nameless = { type: 'group', key: 'group:system:ops' } as unknown as Group;
    vi.mocked(getMembers).mockReturnValue([nameless]);

    expect(listRoleMembers('role:system.admin')[0]?.displayName).toBe('ops');
  });

  it('answers an empty list for a role nobody holds', () => {
    vi.mocked(getMembers).mockReturnValue([]);

    expect(listRoleMembers('role:system.admin')).toEqual([]);
  });
});

describe('createRole', () => {
  function input(overrides: Partial<RoleInput> = {}): RoleInput {
    return { displayName: 'Editors', members: [], ...overrides };
  }

  it('creates the role from the name and the scalars given', () => {
    vi.mocked(createRolePrincipal).mockReturnValue(role('role:editors', 'Editors'));

    createRole('editors', input({ description: 'Edits things' }));

    expect(vi.mocked(createRolePrincipal)).toHaveBeenCalledWith({
      name: 'editors',
      displayName: 'Editors',
      description: 'Edits things',
    });
  });

  it('gives the new role every member listed', () => {
    vi.mocked(createRolePrincipal).mockReturnValue(role('role:editors', 'Editors'));

    createRole('editors', input({ members: ['user:system:su', 'group:system:ops'] }));

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:editors', [
      'user:system:su',
      'group:system:ops',
    ]);
  });

  it('touches no membership for a role created with nobody in it', () => {
    vi.mocked(createRolePrincipal).mockReturnValue(role('role:editors', 'Editors'));

    createRole('editors', input());

    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(removeMembers)).not.toHaveBeenCalled();
  });

  it('answers the role the platform created', () => {
    const created = role('role:editors', 'Editors');
    vi.mocked(createRolePrincipal).mockReturnValue(created);

    expect(createRole('editors', input())).toBe(created);
  });
});

describe('updateRole', () => {
  function changes(overrides: Partial<RoleChanges> = {}): RoleChanges {
    return { displayName: 'Editors', addMembers: [], removeMembers: [], ...overrides };
  }

  function modifiable(key: string) {
    vi.mocked(modifyRole).mockImplementation(({ editor }) =>
      editor(role(key, 'Whatever', { description: 'Before' })),
    );
  }

  // What `getRole` reads back: a platform role's scalars are checked against it.
  function stored(key: string, displayName = 'Editors', overrides: Partial<Role> = {}) {
    vi.mocked(getPrincipal).mockImplementation((asked) =>
      asked.startsWith('role:') ? role(key, displayName, overrides) : member(asked),
    );
  }

  function nothingWritten() {
    expect(vi.mocked(modifyRole)).not.toHaveBeenCalled();
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(removeMembers)).not.toHaveBeenCalled();
  }

  it('writes the scalars through the editor the platform hands it', () => {
    stored('role:editors', 'Whatever');
    modifiable('role:editors');

    const updated = updateRole(
      'role:editors',
      changes({ displayName: 'Content editors', description: 'After' }),
    );

    expect(updated.displayName).toBe('Content editors');
    expect(updated.description).toBe('After');
  });

  it('clears a description the edit dropped, with an empty string rather than nothing', () => {
    stored('role:editors', 'Whatever');
    modifiable('role:editors');

    expect(updateRole('role:editors', changes()).description).toBe('');
  });

  it('reads no membership at all when the member list did not move', () => {
    stored('role:editors', 'Whatever');
    modifiable('role:editors');

    updateRole('role:editors', changes({ description: 'Just the description' }));

    expect(vi.mocked(getMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(removeMembers)).not.toHaveBeenCalled();
  });

  it('applies exactly the members it was told moved', () => {
    stored('role:editors', 'Whatever');
    modifiable('role:editors');

    updateRole(
      'role:editors',
      changes({ addMembers: ['group:system:writers'], removeMembers: ['group:system:ops'] }),
    );

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:editors', ['group:system:writers']);
    expect(vi.mocked(removeMembers)).toHaveBeenCalledWith('role:editors', ['group:system:ops']);
  });

  it('refuses to take the super user out of the administrators role', () => {
    stored('role:system.admin');
    modifiable('role:system.admin');

    expect(() =>
      updateRole('role:system.admin', changes({ removeMembers: ['user:system:su'] })),
    ).toThrow('Cannot remove [user:system:su] from [role:system.admin]');
    expect(vi.mocked(removeMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
  });

  it('lets the administrators role gain members while its scalars stay', () => {
    stored('role:system.admin');
    modifiable('role:system.admin');

    updateRole('role:system.admin', changes({ addMembers: ['group:system:ops'] }));

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:system.admin', ['group:system:ops']);
  });

  it('refuses to rename a platform role, writing nothing', () => {
    stored('role:cms.admin', 'Content Manager Administrator');

    expect(() =>
      updateRole(
        'role:cms.admin',
        changes({ displayName: 'Admins', addMembers: ['group:system:ops'] }),
      ),
    ).toThrow(
      'Cannot change the display name or description of [role:cms.admin]: the platform owns it',
    );
    nothingWritten();
  });

  it('refuses to change the description of a platform role, writing nothing', () => {
    stored('role:system.admin', 'Editors', { description: 'Before' });

    expect(() => updateRole('role:system.admin', changes({ description: 'After' }))).toThrow(
      /Cannot change the display name or description of \[role:system\.admin\]/,
    );
    nothingWritten();
  });

  it('reads an unnamed platform role under the name from its key, as the editor sends it back', () => {
    stored('role:system.user.admin', '');
    modifiable('role:system.user.admin');

    updateRole('role:system.user.admin', changes({ displayName: 'system.user.admin' }));

    expect(vi.mocked(modifyRole)).toHaveBeenCalled();
  });

  it('refuses any member change on Everyone and Authenticated, writing nothing', () => {
    stored('role:system.everyone', 'Everyone');
    expect(() =>
      updateRole(
        'role:system.everyone',
        changes({ displayName: 'Everyone', addMembers: ['user:system:alice'] }),
      ),
    ).toThrow('Cannot change the members of [role:system.everyone]: the platform implies them');
    stored('role:system.authenticated', 'Authenticated');
    expect(() =>
      updateRole(
        'role:system.authenticated',
        changes({ displayName: 'Authenticated', removeMembers: ['group:system:ops'] }),
      ),
    ).toThrow(/Cannot change the members of \[role:system\.authenticated\]/);
    nothingWritten();
  });

  it('fails for a platform role nothing answers to, writing nothing', () => {
    expect(() => updateRole('role:system.gone', changes())).toThrow(
      'No role answers to [role:system.gone]',
    );
    nothingWritten();
  });

  it('lets a project role be renamed, since the platform does not own it', () => {
    stored('role:cms.project.default.owner');
    modifiable('role:cms.project.default.owner');

    const updated = updateRole(
      'role:cms.project.default.owner',
      changes({ displayName: 'Owners' }),
    );

    expect(updated.displayName).toBe('Owners');
  });

  // ! The platform stores a member as the exact string and removes it by comparing strings, so a member
  // ! added under another case would outlive the removal the UI sends under the real key.
  it('adds a member under the key the platform keeps, and removes one as it was given', () => {
    vi.mocked(getPrincipal).mockImplementation((asked) =>
      asked.startsWith('role:')
        ? role('role:editors', 'Editors')
        : user('user:system:alice', 'Alice'),
    );
    modifiable('role:editors');

    updateRole(
      'role:editors',
      changes({ addMembers: ['user:SYSTEM:Alice'], removeMembers: ['user:SYSTEM:Bob'] }),
    );

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:editors', ['user:system:alice']);
    expect(vi.mocked(removeMembers)).toHaveBeenCalledWith('role:editors', ['user:SYSTEM:Bob']);
  });

  it('refuses a new member nothing answers to, before any write', () => {
    vi.mocked(getPrincipal).mockImplementation((asked) =>
      asked.startsWith('role:') ? role('role:editors', 'Editors') : null,
    );

    expect(() =>
      updateRole(
        'role:editors',
        changes({ displayName: 'Writers', addMembers: ['user:system:gone'] }),
      ),
    ).toThrow('No user answers to [user:system:gone]');
    nothingWritten();
  });

  // ! XP finds a role under any case of its key, so each refusal has to know it under any case too.
  it('knows a platform role under a key spelled in another case', () => {
    stored('role:system.everyone', 'Everyone');
    expect(() =>
      updateRole(
        'role:SYSTEM.Everyone',
        changes({ displayName: 'Everyone', addMembers: ['user:system:alice'] }),
      ),
    ).toThrow('Cannot change the members of [role:system.everyone]: the platform implies them');

    stored('role:cms.admin', 'Content Manager Administrator');
    expect(() => updateRole('role:CMS.ADMIN', changes({ displayName: 'Admins' }))).toThrow(
      'Cannot change the display name or description of [role:cms.admin]: the platform owns it',
    );
    nothingWritten();
  });

  it('fails for a role the platform loses between the read and the write', () => {
    stored('role:gone');
    vi.mocked(modifyRole).mockReturnValue(null);

    expect(() => updateRole('role:gone', changes())).toThrow('No role answers to [role:gone]');
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
  });
});

describe('updateRole, for a caller without the administrator role', () => {
  function storedRole(stored: Role) {
    vi.mocked(getPrincipal).mockImplementation((key) =>
      key.startsWith('role:') ? stored : member(key),
    );
  }

  beforeEach(() => {
    vi.mocked(hasRole).mockImplementation((key) => key === 'role:system.user.admin');
    vi.mocked(getMembers).mockReturnValue([]);
  });

  it.each(['role:system.admin', 'role:SYSTEM.ADMIN'])(
    'keeps the members of the administrator role asked for as %s, writing nothing at all',
    (key) => {
      storedRole(role('role:system.admin', 'Administrator'));

      expect(() =>
        updateRole(key, {
          displayName: 'Administrator',
          addMembers: ['user:corp:mallory'],
          removeMembers: [],
        }),
      ).toThrow('Members of [role:system.admin] can only be changed by an administrator');
      expect(vi.mocked(modifyRole)).not.toHaveBeenCalled();
      expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
    },
  );

  it("changes the members of any other role, the user administrators' included", () => {
    storedRole(role('role:system.user.admin', 'Users Administrator'));
    vi.mocked(modifyRole).mockImplementation(({ editor }) =>
      editor(role('role:system.user.admin', 'Users Administrator')),
    );

    updateRole('role:system.user.admin', {
      displayName: 'Users Administrator',
      addMembers: ['user:corp:alice'],
      removeMembers: [],
    });

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:system.user.admin', [
      'user:corp:alice',
    ]);
  });
});
