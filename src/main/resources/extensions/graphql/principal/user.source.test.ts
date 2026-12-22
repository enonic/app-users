import { getIdProvider, getIdProviderDescriptor } from '/lib/idprovider';
import { generateKid } from '/lib/publickey';
import {
  addMembers,
  changePassword,
  createUser as createUserPrincipal,
  findUsers,
  getMembers,
  getMemberships,
  getPrincipal,
  getProfile,
  getUser as getCaller,
  type Group,
  hasRole,
  modifyProfile,
  modifyUser,
  removeMembers,
  type Role,
  type User,
} from '/lib/xp/auth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  addPublicKey,
  countUsers,
  createUser,
  escapeQueryValue,
  findUserByEmail,
  getUser,
  listUserGroups,
  listUserItems,
  listUserPublicKeys,
  listUserRoles,
  listUsers,
  removePublicKey,
  updateUser,
  type UserChanges,
  type UserInput,
} from './user.source';

type LibIdProvider = NonNullable<ReturnType<typeof getIdProvider>>;

// The guards read one provider at a time, so the store is a lookup rather than a list.
function providerStore(providers: readonly LibIdProvider[]): void {
  vi.mocked(getIdProvider).mockImplementation(
    ({ idProvider }) => providers.find(({ key }) => key === idProvider) ?? null,
  );
}

function localProvider(key: string): LibIdProvider {
  return { key, displayName: key };
}

function remoteProvider(key: string): LibIdProvider {
  return {
    key,
    displayName: key,
    idProviderConfig: { applicationKey: 'com.example.remote', config: [] },
  };
}

// As XP binds it: to the standard ID provider, whose descriptor the resolution never asks for.
function systemProvider(): LibIdProvider {
  return {
    key: 'system',
    displayName: 'System',
    idProviderConfig: { applicationKey: 'com.enonic.xp.app.standardidprovider', config: [] },
  };
}

// Every descriptor reads EXTERNAL, so the system store is LOCAL by its exemption alone.
function boundProviders(): void {
  providerStore([systemProvider(), remoteProvider('remote')]);
  vi.mocked(getIdProviderDescriptor).mockReturnValue({ mode: 'EXTERNAL', hasConfig: false });
}

function user(name: string, displayName: string): User {
  return {
    type: 'user',
    key: `user:system:${name}` as User['key'],
    displayName,
    login: name,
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

function role(key: string, displayName: string): Role {
  return {
    type: 'role',
    key: key as Role['key'],
    displayName,
    modifiedTime: '2026-08-01T10:00:00Z',
  };
}

function found(hits: User[], total = hits.length) {
  return { total, count: hits.length, hits };
}

// What one typed term becomes: whole word or prefix, diacritics folded, or a fragment of a named field.
const ALICE =
  '(fulltext("_allText,displayName","alice","AND") OR ngram("_allText,displayName","alice","AND") OR displayName LIKE "*alice*" OR email LIKE "*alice*" OR login LIKE "*alice*")';

/** The single argument `findUsers` was called with. */
function calledWith() {
  return vi.mocked(findUsers).mock.calls[0]?.[0];
}

// The platform as a store. A principal named answers to its key in any case, as XP finds a node by a
// path in any case and answers with the node's own key; every other key answers as itself.
function stored(...principals: (User | Group | Role)[]): void {
  vi.mocked(getPrincipal).mockImplementation(
    (key) =>
      principals.find((principal) => principal.key.toLowerCase() === key.toLowerCase()) ??
      itself(key),
  );
}

function itself(key: string): User | Group | Role {
  if (key.startsWith('role:')) {
    return role(key, key);
  }

  return key.startsWith('group:')
    ? group(key, key)
    : { ...user(key.split(':')[2] ?? key, key), key: key as User['key'] };
}

// An administrator unless a test says otherwise: what only one may do has its own describe below.
beforeEach(() => {
  vi.mocked(hasRole).mockReturnValue(true);
  stored();
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('listUsers', () => {
  it('answers with the page and the size of the whole match', () => {
    vi.mocked(findUsers).mockReturnValue(found([user('alice', 'Alice Ward')], 137));

    expect(listUsers({ start: 0, count: 50 })).toEqual({
      total: 137,
      hits: [user('alice', 'Alice Ward')],
    });
  });

  it('pages from where it was asked to', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ start: 100, count: 50 });

    expect(calledWith()?.start).toBe(100);
    expect(calledWith()?.count).toBe(50);
  });

  it('asks for fifty when no page size was given', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({});

    expect(calledWith()?.count).toBe(50);
  });

  it('caps the page size, whatever it was asked for', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ count: 100000 });

    expect(calledWith()?.count).toBe(100);
  });

  // ! An upper bound alone would let this through: `count: -1` is `GET_ALL_SIZE_FLAG`, so `findUsers`
  // ! would read the whole directory inside the app's one JS thread.
  it('refuses a negative page size rather than reading every user', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ count: -1 });

    expect(calledWith()?.count).toBe(0);
  });

  // Zero is not a mistake: it asks for the total and no rows at all.
  it('passes a zero page size through, since it is a count without rows', () => {
    vi.mocked(findUsers).mockReturnValue(found([], 137));

    expect(listUsers({ count: 0 })).toEqual({ total: 137, hits: [] });
    expect(calledWith()?.count).toBe(0);
  });

  // ! Elasticsearch refuses `from + size` past its result window and `SecurityServiceImpl` does not catch
  // ! it, so an unclamped offset blanks the whole list rather than ending the paging.
  it('stops paging at the result window rather than letting the search fail', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ start: 50_000, count: 50 });

    expect(calledWith()?.start).toBe(9900);
  });

  // ! The two clamps are one rule: `from + size` must stay inside the result window, so raising the page
  // ! size without lowering the reach would breach it again.
  it('keeps the furthest page inside the result window', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ start: 50_000, count: 50_000 });

    const asked = calledWith();
    expect((asked?.start ?? 0) + (asked?.count ?? 0)).toBeLessThanOrEqual(10_000);
  });

  it('refuses a negative offset', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ start: -10 });

    expect(calledWith()?.start).toBe(0);
  });

  it('searches with no constraint at all when nothing narrows it', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({});

    expect(calledWith()?.query).toBe('');
  });

  it('searches a whole word, a typed prefix or a fragment inside the display name, email or login', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: 'alice' });

    expect(calledWith()?.query).toBe(ALICE);
  });

  // ! Whole to `fulltext` and `ngram`, or a quoted phrase and the `|` operator stop meaning anything.
  it('sends the text whole to the analyzed clauses and needs every term as a fragment', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: ' lic | ard ' });

    expect(calledWith()?.query).toBe(
      '(fulltext("_allText,displayName","lic | ard","AND") OR ngram("_allText,displayName","lic | ard","AND") OR ((displayName LIKE "*lic*" OR email LIKE "*lic*" OR login LIKE "*lic*") AND (displayName LIKE "*|*" OR email LIKE "*|*" OR login LIKE "*|*") AND (displayName LIKE "*ard*" OR email LIKE "*ard*" OR login LIKE "*ard*")))',
    );
  });

  // ! Unescaped, a typed `*` would match any run of characters and `?` any one.
  it('reads a typed wildcard as text in the fragment match', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: 'a*b?c\\d' });

    expect(calledWith()?.query).toContain('displayName LIKE "*a\\\\*b\\\\?c\\\\\\\\d*"');
  });

  it('leaves a quoted phrase to the analyzed clauses, which read it whole', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: '"anna maria"' });

    expect(calledWith()?.query).toBe(
      '(fulltext("_allText,displayName","\\"anna maria\\"","AND") OR ngram("_allText,displayName","\\"anna maria\\"","AND"))',
    );
  });

  // ! Split on whitespace, the phrase became `LIKE "*\"anna*"`, which nothing matches: the fragment was lost.
  it('needs the phrase and every unquoted word as a fragment when the two are mixed', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: 'nna "maria berg" erg' });

    expect(calledWith()?.query).toBe(
      '(fulltext("_allText,displayName","nna \\"maria berg\\" erg","AND") OR ngram("_allText,displayName","nna \\"maria berg\\" erg","AND") OR (ngram("_allText,displayName","\\"maria berg\\"","AND") AND (displayName LIKE "*nna*" OR email LIKE "*nna*" OR login LIKE "*nna*") AND (displayName LIKE "*erg*" OR email LIKE "*erg*" OR login LIKE "*erg*")))',
    );
  });

  it('drops a quote left open from the fragments, as the analyzed clauses drop it', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: '"nna aria' });

    expect(calledWith()?.query).toBe(
      '(fulltext("_allText,displayName","\\"nna aria","AND") OR ngram("_allText,displayName","\\"nna aria","AND") OR ((displayName LIKE "*nna*" OR email LIKE "*nna*" OR login LIKE "*nna*") AND (displayName LIKE "*aria*" OR email LIKE "*aria*" OR login LIKE "*aria*")))',
    );
  });

  it('splits the fragments at a quote left open inside a word', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: 'nna"aria' });

    expect(calledWith()?.query).toBe(
      '(fulltext("_allText,displayName","nna\\"aria","AND") OR ngram("_allText,displayName","nna\\"aria","AND") OR ((displayName LIKE "*nna*" OR email LIKE "*nna*" OR login LIKE "*nna*") AND (displayName LIKE "*aria*" OR email LIKE "*aria*" OR login LIKE "*aria*")))',
    );
  });

  // ! Required as a fragment arm, `-"anna maria"` brought back `Anna-Maria Berg`: the phrase and a hyphen.
  it('leaves a negated phrase to the analyzed clauses alone', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: '-"anna maria" erg' });

    expect(calledWith()?.query).toBe(
      '(fulltext("_allText,displayName","-\\"anna maria\\" erg","AND") OR ngram("_allText,displayName","-\\"anna maria\\" erg","AND"))',
    );
  });

  it('ignores a phrase with nothing in it', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: '"" alice " "' });

    expect(calledWith()?.query).toBe(ALICE);
  });

  it('searches with no constraint when empty phrases are all there is', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: ' "" ' });

    expect(calledWith()?.query).toBe('');
  });

  it('ignores a blank search', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: '   ' });

    expect(calledWith()?.query).toBe('');
  });

  it('filters by provider through the node property that carries it', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ idProviders: ['ldap'] });

    expect(calledWith()?.query).toBe('userStoreKey="ldap"');
  });

  it('ORs several providers, so the filter can tick more than one', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ idProviders: ['ldap', 'system'] });

    expect(calledWith()?.query).toBe('(userStoreKey="ldap" OR userStoreKey="system")');
  });

  it('answers no user for an empty provider list, as no provider passes', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    expect(listUsers({ idProviders: [] })).toEqual({ total: 0, hits: [] });
    expect(findUsers).not.toHaveBeenCalled();
  });

  // ? What keeps the system store's users off the Users screen: they are served by the Service Accounts
  // ? section instead, and the exclusion holds whatever else narrows the query.
  it('excludes a provider through the same node property, negated', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ excludeIdProviders: ['system'] });

    expect(calledWith()?.query).toBe('userStoreKey!="system"');
  });

  it('ANDs an exclusion onto the search and the provider filter', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: 'alice', idProviders: ['ldap'], excludeIdProviders: ['system'] });

    expect(calledWith()?.query).toBe(`${ALICE} AND userStoreKey="ldap" AND userStoreKey!="system"`);
  });

  it('escapes an excluded provider like every other value', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ excludeIdProviders: ['od"d'] });

    expect(calledWith()?.query).toBe('userStoreKey!="od\\"d"');
  });

  it('ignores an empty exclusion list', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ excludeIdProviders: [] });

    expect(calledWith()?.query).toBe('');
  });

  it('combines a search and a provider filter', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: 'alice', idProviders: ['ldap'] });

    expect(calledWith()?.query).toBe(`${ALICE} AND userStoreKey="ldap"`);
  });

  // ! A typed quote used to be enough to break the query on app-users. It has to reach the parser as a
  // ! literal, not as the end of one.
  it('escapes a quote in the search rather than ending the literal', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ search: 'say "hi"' });

    expect(calledWith()?.query).toContain('"say \\"hi\\""');
  });

  it('escapes the provider filter too, not only the search', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ idProviders: ['od"d'] });

    expect(calledWith()?.query).toBe('userStoreKey="od\\"d"');
  });

  // ! The tie-break has to be a field that is actually written and unique, or paging is unsound: an
  // ! unwritten property is silently ignored by the sort, and `_name` repeats across providers.
  it('orders by display name, with the node path breaking ties', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ sort: 'displayNameAsc' });
    expect(calledWith()?.sort).toBe('displayName ASC, _path ASC');

    vi.resetAllMocks();
    vi.mocked(findUsers).mockReturnValue(found([]));
    listUsers({ sort: 'displayNameDesc' });
    expect(calledWith()?.sort).toBe('displayName DESC, _path ASC');
  });

  it('groups by id provider, with display name ordering the users inside one', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({ sort: 'idProviderAsc' });
    expect(calledWith()?.sort).toBe('userStoreKey ASC, displayName ASC, _path ASC');

    vi.resetAllMocks();
    vi.mocked(findUsers).mockReturnValue(found([]));
    listUsers({ sort: 'idProviderDesc' });
    expect(calledWith()?.sort).toBe('userStoreKey DESC, displayName ASC, _path ASC');
  });

  it('orders by display name ascending when nothing was asked for', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    listUsers({});

    expect(calledWith()?.sort).toBe('displayName ASC, _path ASC');
  });
});

describe('countUsers', () => {
  it('asks for the total alone, under the expression the list sends', () => {
    vi.mocked(findUsers).mockReturnValue(found([], 12));

    expect(countUsers('ldap', 'alice')).toBe(12);
    expect(calledWith()).toEqual({
      start: 0,
      count: 0,
      query: `${ALICE} AND userStoreKey="ldap"`,
    });
  });
});

describe('listUserItems', () => {
  // ! The same expression as the count, or a set could count a user its page leaves out.
  it('pages the users the count counts, ordered so the pages do not overlap', () => {
    vi.mocked(findUsers).mockReturnValue(found([user('alice', 'Alice Ward')]));

    expect(listUserItems('ldap', 'alice', 100, -1)).toEqual([
      { key: 'user:system:alice', type: 'user', displayName: 'Alice Ward' },
    ]);
    expect(calledWith()).toEqual({
      start: 100,
      count: -1,
      query: `${ALICE} AND userStoreKey="ldap"`,
      sort: 'displayName ASC, _path ASC',
    });
  });
});

describe('escapeQueryValue', () => {
  it('escapes a double quote', () => {
    expect(escapeQueryValue('say "hi"')).toBe('say \\"hi\\"');
  });

  it('escapes a backslash before the quotes, so an escape is not escaped twice', () => {
    expect(escapeQueryValue('c:\\path "x"')).toBe('c:\\\\path \\"x\\"');
  });

  it('leaves an ordinary value alone', () => {
    expect(escapeQueryValue('alice ward')).toBe('alice ward');
  });
});

describe('getUser', () => {
  it('answers with the user a key names', () => {
    vi.mocked(getPrincipal).mockReturnValue(user('alice', 'Alice Ward'));

    expect(getUser('user:system:alice')).toEqual(user('alice', 'Alice Ward'));
  });

  it('answers null for a key no user holds, which is not a failure', () => {
    vi.mocked(getPrincipal).mockReturnValue(null);

    expect(getUser('user:system:nobody')).toBeNull();
  });

  // ! `getPrincipal` answers for whatever a key names, so without a shape check a group would be served
  // ! as a user and its memberships read as that user's.
  it('answers null for a key that names something other than a user, without asking', () => {
    expect(getUser('group:system:editors')).toBeNull();
    expect(getUser('role:system.admin')).toBeNull();
    expect(vi.mocked(getPrincipal)).not.toHaveBeenCalled();
  });

  // ! `PrincipalKey.from` throws on a key it cannot parse, so an unchecked one would surface as a failed
  // ! request instead of nothing found — `/users/garbage` is reachable from the address bar.
  it('answers null for a malformed key rather than letting the platform throw', () => {
    expect(getUser('garbage')).toBeNull();
    expect(getUser('user:system:alice:extra')).toBeNull();
    expect(getUser('')).toBeNull();
    expect(vi.mocked(getPrincipal)).not.toHaveBeenCalled();
  });

  // ! The shape check is only a superset of what XP accepts — `ID_VALIDATOR` also rejects spaces and HTML
  // ! specials, and does it by throwing. A key that gets past the pattern and dies in the platform still
  // ! has to read as "no such user".
  it('answers null for a key the platform itself refuses to parse', () => {
    vi.mocked(getPrincipal).mockImplementation(() => {
      throw new Error('Invalid principal id: al ice');
    });

    expect(getUser('user:system:al ice')).toBeNull();
  });
});

describe('findUserByEmail', () => {
  it('asks the provider for the one user holding the email', () => {
    vi.mocked(findUsers).mockReturnValue(found([user('alice', 'Alice Ward')]));

    expect(findUserByEmail('system', 'alice@example.com')).toEqual(user('alice', 'Alice Ward'));
    expect(calledWith()).toEqual({
      start: 0,
      count: 1,
      query: 'userStoreKey="system" AND email="alice@example.com"',
    });
  });

  it('answers null when no user in the provider holds it', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    expect(findUserByEmail('system', 'nobody@example.com')).toBeNull();
  });

  it('trims the address and escapes what it interpolates', () => {
    vi.mocked(findUsers).mockReturnValue(found([]));

    findUserByEmail('sto"re', '  a"b@example.com  ');

    expect(calledWith()?.query).toBe('userStoreKey="sto\\"re" AND email="a\\"b@example.com"');
  });

  it('asks nothing of a blank address or provider', () => {
    expect(findUserByEmail('system', '   ')).toBeNull();
    expect(findUserByEmail('', 'alice@example.com')).toBeNull();
    expect(findUsers).not.toHaveBeenCalled();
  });
});

describe('listUserRoles and listUserGroups', () => {
  it('passes the caller through to the platform, both ways', () => {
    vi.mocked(getMemberships).mockReturnValue([]);

    listUserRoles('user:system:alice' as User['key'], true);
    expect(vi.mocked(getMemberships)).toHaveBeenCalledWith('user:system:alice', true);

    listUserGroups('user:system:alice' as User['key'], false);
    expect(vi.mocked(getMemberships)).toHaveBeenCalledWith('user:system:alice', false);
  });

  it('splits the memberships and sorts each by display name', () => {
    vi.mocked(getMemberships).mockReturnValue([
      role('role:system.admin', 'Administrator'),
      group('group:system:editors', 'Editors'),
      group('group:system:contributors', 'Contributors'),
    ]);

    expect(listUserRoles('user:system:alice' as User['key'], true).map(({ key }) => key)).toEqual([
      'role:system.admin',
    ]);
    expect(
      listUserGroups('user:system:alice' as User['key'], true).map(
        ({ displayName }) => displayName,
      ),
    ).toEqual(['Contributors', 'Editors']);
  });

  it('answers empty for a user in nothing', () => {
    vi.mocked(getMemberships).mockReturnValue([]);

    expect(listUserRoles('user:system:alice' as User['key'], true)).toEqual([]);
  });
});

describe('listUserPublicKeys', () => {
  it('answers empty for a profile that carries none', () => {
    vi.mocked(getProfile).mockReturnValue({});

    expect(listUserPublicKeys('user:system:alice')).toEqual([]);
  });

  it('answers empty for a user with no profile at all', () => {
    vi.mocked(getProfile).mockReturnValue(null);

    expect(listUserPublicKeys('user:system:alice')).toEqual([]);
  });

  it('wraps a single key, which the profile does not store as an array', () => {
    const key = { kid: 'abc', label: 'Laptop' };
    vi.mocked(getProfile).mockReturnValue({ publicKeys: key });

    expect(listUserPublicKeys('user:system:alice')).toEqual([key]);
  });

  it('passes several through in order', () => {
    const keys = [{ kid: 'abc' }, { kid: 'def' }];
    vi.mocked(getProfile).mockReturnValue({ publicKeys: keys });

    expect(listUserPublicKeys('user:system:alice')).toEqual(keys);
  });
});

describe('createUser', () => {
  function input(overrides: Partial<UserInput> = {}): UserInput {
    return { displayName: 'Alice', roles: [], groups: [], ...overrides };
  }

  function providers(...keys: string[]): void {
    providerStore(keys.map(localProvider));
  }

  it('creates the user in the provider named, from the scalars given', () => {
    providers('system');
    vi.mocked(createUserPrincipal).mockReturnValue(user('alice', 'Alice'));

    createUser('system', 'alice', input({ email: 'alice@example.com' }));

    expect(vi.mocked(createUserPrincipal)).toHaveBeenCalledWith({
      idProvider: 'system',
      name: 'alice',
      displayName: 'Alice',
      email: 'alice@example.com',
      disabled: false,
    });
  });

  it('creates a disabled user disabled, in the same write', () => {
    providers('system');
    vi.mocked(createUserPrincipal).mockReturnValue(user('alice', 'Alice'));

    createUser('system', 'alice', input({ disabled: true }));

    expect(vi.mocked(createUserPrincipal)).toHaveBeenCalledWith(
      expect.objectContaining({ disabled: true }),
    );
  });

  it('sets a password when one was given, against the key the platform answered', () => {
    providers('system');
    vi.mocked(createUserPrincipal).mockReturnValue(user('alice', 'Alice'));

    createUser('system', 'alice', input({ password: 'Str0ng!Passw0rd' }));

    expect(vi.mocked(changePassword)).toHaveBeenCalledWith({
      userKey: 'user:system:alice',
      password: 'Str0ng!Passw0rd',
    });
  });

  it('leaves a user without a password alone rather than clearing one', () => {
    providers('system');
    vi.mocked(createUserPrincipal).mockReturnValue(user('alice', 'Alice'));

    createUser('system', 'alice', input());

    expect(vi.mocked(changePassword)).not.toHaveBeenCalled();
  });

  it('adds every role and group listed, each against its own key', () => {
    providers('system');
    vi.mocked(createUserPrincipal).mockReturnValue(user('alice', 'Alice'));

    createUser(
      'system',
      'alice',
      input({ roles: ['role:cms.admin'], groups: ['group:system:editors'] }),
    );

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:cms.admin', ['user:system:alice']);
    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('group:system:editors', [
      'user:system:alice',
    ]);
  });

  it('refuses a provider that no longer exists, without creating anything', () => {
    providers('store');

    expect(() => createUser('gone', 'alice', input())).toThrow('No ID provider answers to [gone]');
    expect(vi.mocked(createUserPrincipal)).not.toHaveBeenCalled();
  });

  it('answers the user the platform created', () => {
    providers('system');
    const created = user('alice', 'Alice');
    vi.mocked(createUserPrincipal).mockReturnValue(created);

    expect(createUser('system', 'alice', input())).toBe(created);
  });
});

describe('updateUser', () => {
  it('refuses to take the super user out of the administrators role, before any write', () => {
    boundProviders();
    stored(user('su', 'Super User'));

    expect(() =>
      updateUser('user:system:su', {
        displayName: 'Super User',
        password: 'secret',
        addRoles: ['role:cms.admin'],
        removeRoles: ['role:system.admin'],
        addGroups: [],
        removeGroups: [],
      }),
    ).toThrow('Cannot remove [user:system:su] from [role:system.admin]');

    expect(vi.mocked(changePassword)).not.toHaveBeenCalled();
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(removeMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  beforeEach(boundProviders);

  function changes(overrides: Partial<UserChanges> = {}): UserChanges {
    return {
      displayName: 'Alice',
      addRoles: [],
      removeRoles: [],
      addGroups: [],
      removeGroups: [],
      ...overrides,
    };
  }

  function modifiable(name: string) {
    stored(user(name, 'Whatever'));
    vi.mocked(modifyUser).mockImplementation(({ editor }) =>
      editor({ ...user(name, 'Whatever'), email: 'before@example.com' }),
    );
  }

  it('writes the scalars through the editor the platform hands it', () => {
    modifiable('alice');

    const updated = updateUser(
      'user:system:alice',
      changes({ displayName: 'Alice Smith', email: 'after@example.com' }),
    );

    expect(updated.displayName).toBe('Alice Smith');
    expect(updated.email).toBe('after@example.com');
  });

  it('disables and enables a user through the editor', () => {
    modifiable('alice');

    expect(updateUser('user:system:alice', changes({ disabled: true })).disabled).toBe(true);
    expect(updateUser('user:system:alice', changes({ disabled: false })).disabled).toBe(false);
  });

  it('leaves the flag as it is when the edit says nothing of it', () => {
    stored({ ...user('alice', 'Alice'), disabled: true });
    vi.mocked(modifyUser).mockImplementation(({ editor }) =>
      editor({ ...user('alice', 'Alice'), disabled: true }),
    );

    expect(updateUser('user:system:alice', changes()).disabled).toBe(true);
  });

  it('refuses to disable su or anonymous, writing nothing', () => {
    stored(user('su', 'Super User'));

    expect(() =>
      updateUser('user:system:su', changes({ displayName: 'Super User', disabled: true })),
    ).toThrow(/Cannot change the disabled state of \[user:system:su\]/);

    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('refuses the caller disabling their own account, writing nothing', () => {
    modifiable('alice');
    vi.mocked(getCaller).mockReturnValue(user('alice', 'Alice'));

    expect(() =>
      updateUser(
        'user:system:alice',
        changes({ disabled: true, password: 'secret', addRoles: ['role:cms.admin'] }),
      ),
    ).toThrow('Cannot disable [user:system:alice]: it is the user making the change');

    expect(vi.mocked(changePassword)).not.toHaveBeenCalled();
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('lets the caller disable another user', () => {
    modifiable('alice');
    vi.mocked(getCaller).mockReturnValue(user('bob', 'Bob'));

    expect(updateUser('user:system:alice', changes({ disabled: true })).disabled).toBe(true);
  });

  it('lets su through when the flag it is sent is the one it already has, without modifying it', () => {
    modifiable('su');

    expect(() =>
      updateUser('user:system:su', changes({ displayName: 'Whatever', disabled: false })),
    ).not.toThrow();

    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('clears an email the edit dropped, with an empty string rather than nothing', () => {
    modifiable('alice');

    expect(updateUser('user:system:alice', changes()).email).toBe('');
  });

  it('touches no password and no membership when only the scalars moved', () => {
    modifiable('alice');

    updateUser('user:system:alice', changes({ displayName: 'Alice Smith' }));

    expect(vi.mocked(changePassword)).not.toHaveBeenCalled();
    expect(vi.mocked(getMemberships)).not.toHaveBeenCalled();
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(removeMembers)).not.toHaveBeenCalled();
  });

  it('sets a password that was given', () => {
    modifiable('alice');

    updateUser('user:system:alice', changes({ password: 'Str0ng!Passw0rd' }));

    expect(vi.mocked(changePassword)).toHaveBeenCalledWith({
      userKey: 'user:system:alice',
      password: 'Str0ng!Passw0rd',
    });
  });

  it('clears the password on an empty string, and only then', () => {
    modifiable('alice');

    updateUser('user:system:alice', changes({ password: '' }));

    expect(vi.mocked(changePassword)).toHaveBeenCalledWith({
      userKey: 'user:system:alice',
      password: null,
    });
  });

  it('applies exactly the roles and groups it was told moved', () => {
    modifiable('alice');

    updateUser(
      'user:system:alice',
      changes({
        addRoles: ['role:cms.expert'],
        removeRoles: ['role:cms.admin'],
        addGroups: ['group:system:editors'],
        removeGroups: ['group:system:ops'],
      }),
    );

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:cms.expert', ['user:system:alice']);
    expect(vi.mocked(removeMembers)).toHaveBeenCalledWith('role:cms.admin', ['user:system:alice']);
    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('group:system:editors', [
      'user:system:alice',
    ]);
    expect(vi.mocked(removeMembers)).toHaveBeenCalledWith('group:system:ops', [
      'user:system:alice',
    ]);
  });

  it('sets the password before touching the profile, so a rejected profile cannot swallow it', () => {
    const order: string[] = [];
    stored(user('alice', 'Alice'));
    vi.mocked(changePassword).mockImplementation(() => {
      order.push('password');
    });
    vi.mocked(modifyUser).mockImplementation(() => {
      order.push('profile');
      throw new Error('Email address is already in use');
    });

    expect(() =>
      updateUser(
        'user:system:alice',
        changes({ password: 'Str0ng!Passw0rd', email: 'taken@example.com' }),
      ),
    ).toThrow('Email address is already in use');
    expect(order).toEqual(['password', 'profile']);
  });

  // ! The memberships go last: a refusal the platform makes on the user's own fields — an email already
  // ! taken, an administrator this caller could not see — then leaves none of them applied.
  it('applies no membership when the platform refuses the fields', () => {
    stored(user('alice', 'Alice'));
    vi.mocked(modifyUser).mockImplementation(() => {
      throw new Error('Email address is already in use');
    });

    expect(() =>
      updateUser(
        'user:system:alice',
        changes({ email: 'taken@example.com', addRoles: ['role:cms.admin'] }),
      ),
    ).toThrow('Email address is already in use');

    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
  });

  it('writes nothing to the user itself when only the memberships moved', () => {
    stored(user('alice', 'Alice'));

    const updated = updateUser('user:system:alice', changes({ addRoles: ['role:cms.admin'] }));

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:cms.admin', ['user:system:alice']);
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
    expect(updated).toEqual(user('alice', 'Alice'));
  });

  it('writes a membership against the key the platform keeps, whatever case the request spelled', () => {
    stored(user('alice', 'Alice'), role('role:cms.admin', 'CMS Admin'));

    updateUser('user:SYSTEM:Alice', changes({ addRoles: ['role:CMS.Admin'] }));

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:cms.admin', ['user:system:alice']);
  });

  it('knows su under a key spelled in another case', () => {
    stored(user('su', 'Super User'));

    expect(() => updateUser('user:SYSTEM:SU', changes({ displayName: 'Root' }))).toThrow(
      /Cannot change the password, display name or email of \[user:system:su\]/,
    );
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('refuses a role or a group nothing answers to, before any write', () => {
    vi.mocked(getPrincipal).mockImplementation((key) =>
      key === 'user:system:alice' ? user('alice', 'Alice') : null,
    );

    expect(() =>
      updateUser(
        'user:system:alice',
        changes({ password: 'Str0ng!Passw0rd', addRoles: ['role:gone'] }),
      ),
    ).toThrow('No role answers to [role:gone]');
    expect(() =>
      updateUser('user:system:alice', changes({ removeGroups: ['group:system:gone'] })),
    ).toThrow('No group answers to [group:system:gone]');

    expect(vi.mocked(changePassword)).not.toHaveBeenCalled();
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('refuses a user that is gone without writing anything', () => {
    vi.mocked(getPrincipal).mockReturnValue(null);

    expect(() =>
      updateUser(
        'user:system:gone',
        changes({ password: 'Str0ng!Passw0rd', addRoles: ['role:cms.admin'] }),
      ),
    ).toThrow('No user answers to [user:system:gone]');

    expect(vi.mocked(changePassword)).not.toHaveBeenCalled();
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('refuses a password for su and anonymous, writing nothing', () => {
    stored(user('su', 'Super User'));

    expect(() =>
      updateUser(
        'user:system:su',
        changes({
          displayName: 'Super User',
          password: 'Str0ng!Passw0rd',
          addGroups: ['group:system:ops'],
        }),
      ),
    ).toThrow(
      'Cannot change the password, display name or email of [user:system:su]: the platform owns it',
    );
    stored(user('anonymous', 'Anonymous User'));
    expect(() =>
      updateUser('user:system:anonymous', changes({ displayName: 'Anonymous User', password: '' })),
    ).toThrow(/Cannot change the password, display name or email of \[user:system:anonymous\]/);

    expect(vi.mocked(changePassword)).not.toHaveBeenCalled();
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('refuses a display name or email change for su, writing nothing', () => {
    stored(user('su', 'Super User'));

    expect(() => updateUser('user:system:su', changes({ displayName: 'Root' }))).toThrow(
      /Cannot change the password, display name or email of \[user:system:su\]/,
    );
    expect(() =>
      updateUser('user:system:su', changes({ displayName: 'Super User', email: 'su@example.com' })),
    ).toThrow(/Cannot change the password, display name or email of \[user:system:su\]/);

    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('lets the memberships of su change while its fields stay', () => {
    modifiable('su');
    stored(user('su', 'Super User'));

    updateUser(
      'user:system:su',
      changes({ displayName: 'Super User', addGroups: ['group:system:ops'] }),
    );

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('group:system:ops', ['user:system:su']);
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('fails when the platform loses the user between the guard and the write', () => {
    stored(user('alice', 'Alice'));
    vi.mocked(modifyUser).mockReturnValue(null);

    expect(() => updateUser('user:system:alice', changes({ displayName: 'Alice Smith' }))).toThrow(
      'No user answers to [user:system:alice]',
    );
  });
});

describe('addPublicKey', () => {
  beforeEach(boundProviders);

  function storedKeys(...keys: { kid: string }[]) {
    vi.mocked(generateKid).mockReturnValue('abc123');
    vi.mocked(modifyProfile).mockImplementation(({ editor }) =>
      editor({ publicKeys: keys } as never),
    );
  }

  it('stores the key under the id the bean computed, with a timestamp', () => {
    storedKeys();

    const written = addPublicKey('user:system:alice', '-----BEGIN PUBLIC KEY-----abc', 'Laptop');

    expect(written.kid).toBe('abc123');
    expect(written.label).toBe('Laptop');
    expect(written.publicKey).toBe('-----BEGIN PUBLIC KEY-----abc');
    expect(written.creationTime).toBeDefined();
  });

  it('keeps the keys already stored', () => {
    storedKeys({ kid: 'other' });

    addPublicKey('user:system:alice', 'pem');

    const profile = vi.mocked(modifyProfile).mock.results[0]?.value as {
      publicKeys: { kid: string }[];
    };
    expect(profile.publicKeys.map(({ kid }) => kid)).toEqual(['other', 'abc123']);
  });

  it('refuses su and anonymous, storing nothing', () => {
    storedKeys();

    expect(() => addPublicKey('user:system:su', 'pem')).toThrow(
      'Cannot change the public keys of [user:system:su]: the platform owns it',
    );
    expect(() => addPublicKey('user:system:anonymous', 'pem')).toThrow(
      /Cannot change the public keys of \[user:system:anonymous\]/,
    );
    expect(vi.mocked(modifyProfile)).not.toHaveBeenCalled();
  });

  it('refuses su under a key spelled in another case', () => {
    stored(user('su', 'Super User'));

    expect(() => addPublicKey('user:SYSTEM:SU', 'pem')).toThrow(
      'Cannot change the public keys of [user:system:su]: the platform owns it',
    );
    expect(vi.mocked(modifyProfile)).not.toHaveBeenCalled();
  });

  it('refuses a key already stored under the same id', () => {
    storedKeys({ kid: 'abc123' });

    expect(() => addPublicKey('user:system:alice', 'pem')).toThrow(
      'A public key with id [abc123] is already stored for [user:system:alice]',
    );
  });

  it('reads a profile holding exactly one key', () => {
    vi.mocked(generateKid).mockReturnValue('abc123');
    vi.mocked(modifyProfile).mockImplementation(({ editor }) =>
      editor({ publicKeys: { kid: 'only' } } as never),
    );

    addPublicKey('user:system:alice', 'pem');

    const profile = vi.mocked(modifyProfile).mock.results[0]?.value as {
      publicKeys: { kid: string }[];
    };
    expect(profile.publicKeys.map(({ kid }) => kid)).toEqual(['only', 'abc123']);
  });
});

describe('removePublicKey', () => {
  beforeEach(boundProviders);

  it('drops the key the id names and answers true', () => {
    vi.mocked(modifyProfile).mockImplementation(({ editor }) =>
      editor({ publicKeys: [{ kid: 'gone' }, { kid: 'kept' }] } as never),
    );

    expect(removePublicKey('user:system:alice', 'gone')).toBe(true);

    const profile = vi.mocked(modifyProfile).mock.results[0]?.value as {
      publicKeys: { kid: string }[];
    };
    expect(profile.publicKeys.map(({ kid }) => kid)).toEqual(['kept']);
  });

  it('refuses su and anonymous, removing nothing', () => {
    expect(() => removePublicKey('user:system:su', 'kid')).toThrow(
      'Cannot change the public keys of [user:system:su]: the platform owns it',
    );
    expect(() => removePublicKey('user:system:anonymous', 'kid')).toThrow(
      /Cannot change the public keys of \[user:system:anonymous\]/,
    );
    expect(vi.mocked(modifyProfile)).not.toHaveBeenCalled();
  });

  it('answers true for an id nothing answers to', () => {
    vi.mocked(modifyProfile).mockImplementation(({ editor }) =>
      editor({ publicKeys: [{ kid: 'kept' }] } as never),
    );

    expect(removePublicKey('user:system:alice', 'never-stored')).toBe(true);
  });
});

describe('password arguments', () => {
  function providers(): void {
    providerStore([localProvider('system')]);
  }

  it('reads an explicit null as "leave the password alone", not as a value', () => {
    providers();
    vi.mocked(createUserPrincipal).mockReturnValue(user('alice', 'Alice'));

    createUser('system', 'alice', {
      displayName: 'Alice',
      password: null as unknown as string,
      roles: [],
      groups: [],
    });

    expect(vi.mocked(changePassword)).not.toHaveBeenCalled();

    stored(user('alice', 'Alice'));
    vi.mocked(modifyUser).mockImplementation(({ editor }) => editor(user('alice', 'Alice')));

    updateUser('user:system:alice', {
      displayName: 'Alice',
      password: null as unknown as string,
      addRoles: [],
      removeRoles: [],
      addGroups: [],
      removeGroups: [],
    });

    expect(vi.mocked(changePassword)).not.toHaveBeenCalled();
  });

  // ! Nothing wraps the principal, the password and the memberships in a transaction, so a refusal that
  // ! arrives after the first write cannot be undone: creating first would leave a passwordless user
  // ! behind under a name the retry can no longer use. Asserting on the writes is the whole point of the
  // ! test — `changePassword` alone would pass with the checks in either order.
  it('refuses whitespace in a password, on both writes, before anything is written', () => {
    providers();
    vi.mocked(createUserPrincipal).mockReturnValue(user('alice', 'Alice'));
    stored(user('alice', 'Alice'));

    expect(() =>
      createUser('system', 'alice', {
        displayName: 'Alice',
        password: 'My Pass 1!',
        roles: ['role:system.admin'],
        groups: [],
      }),
    ).toThrow('A password cannot contain whitespace');

    expect(vi.mocked(createUserPrincipal)).not.toHaveBeenCalled();

    expect(() =>
      updateUser('user:system:alice', {
        displayName: 'Alice',
        password: '   ',
        addRoles: ['role:system.admin'],
        removeRoles: [],
        addGroups: [],
        removeGroups: [],
      }),
    ).toThrow('A password cannot contain whitespace');

    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
    expect(vi.mocked(changePassword)).not.toHaveBeenCalled();
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
  });
});

describe('writes a remote system owns', () => {
  beforeEach(boundProviders);

  const nothing = { displayName: 'Alice', roles: [], groups: [] };
  const noChanges = {
    displayName: 'Alice',
    addRoles: [],
    removeRoles: [],
    addGroups: [],
    removeGroups: [],
  };

  it('refuses to create a user in an EXTERNAL provider, before any write', () => {
    expect(() => createUser('remote', 'alice', nothing)).toThrow(/remote/);

    expect(vi.mocked(createUserPrincipal)).not.toHaveBeenCalled();
  });

  it('refuses a new user whose groups a remote system owns, before any write', () => {
    expect(() =>
      createUser('system', 'alice', { ...nothing, groups: ['group:remote:staff'] }),
    ).toThrow(/remote/);

    expect(vi.mocked(createUserPrincipal)).not.toHaveBeenCalled();
  });

  it('refuses to edit a user of an EXTERNAL provider, before any write', () => {
    stored({
      ...user('alice', 'Alice'),
      key: 'user:remote:alice',
    });

    expect(() => updateUser('user:remote:alice', { ...noChanges, password: 'secret' })).toThrow(
      /remote/,
    );

    expect(vi.mocked(changePassword)).not.toHaveBeenCalled();
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('refuses to rename or re-address a user of an EXTERNAL provider', () => {
    stored({
      ...user('alice', 'Alice'),
      key: 'user:remote:alice',
    });

    expect(() =>
      updateUser('user:remote:alice', { ...noChanges, displayName: 'Alice Remote' }),
    ).toThrow(/remote/);
    expect(() =>
      updateUser('user:remote:alice', { ...noChanges, email: 'alice@example.com' }),
    ).toThrow(/remote/);

    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('refuses to disable a user of an EXTERNAL provider', () => {
    stored({
      ...user('alice', 'Alice'),
      key: 'user:remote:alice',
    });

    expect(() => updateUser('user:remote:alice', { ...noChanges, disabled: true })).toThrow(
      /remote/,
    );

    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  // Memberships live on the role and on the group, where the Roles section writes them as well.
  it('lets a user of an EXTERNAL provider join and leave roles and local groups', () => {
    stored({
      ...user('alice', 'Alice'),
      key: 'user:remote:alice',
    });

    updateUser('user:remote:alice', {
      ...noChanges,
      addRoles: ['role:cms.admin'],
      removeGroups: ['group:system:staff'],
    });

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:cms.admin', ['user:remote:alice']);
    expect(vi.mocked(removeMembers)).toHaveBeenCalledWith('group:system:staff', [
      'user:remote:alice',
    ]);
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('reads whitespace around a stored value as no change, since the client trims what it sends', () => {
    stored({
      ...user('alice', 'Alice '),
      key: 'user:remote:alice',
      email: ' alice@example.com',
    });

    updateUser('user:remote:alice', {
      ...noChanges,
      email: 'alice@example.com',
      addRoles: ['role:cms.admin'],
    });

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:cms.admin', ['user:remote:alice']);
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('refuses to move a local user in or out of a group a remote system owns', () => {
    stored(user('alice', 'Alice'));

    expect(() =>
      updateUser('user:system:alice', { ...noChanges, removeGroups: ['group:remote:staff'] }),
    ).toThrow(/remote/);

    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it('refuses a public key on a user of an EXTERNAL provider, either way', () => {
    expect(() => addPublicKey('user:remote:alice', '-----BEGIN PUBLIC KEY-----abc')).toThrow(
      /remote/,
    );
    expect(() => removePublicKey('user:remote:alice', 'abc123')).toThrow(/remote/);

    expect(vi.mocked(modifyProfile)).not.toHaveBeenCalled();
  });
});

describe('a user who holds the administrator role, for a caller without it', () => {
  beforeEach(() => {
    boundProviders();
    vi.mocked(hasRole).mockImplementation((key) => key === 'role:system.user.admin');
    // alice holds the role through the ops group; bob holds nothing.
    vi.mocked(getMembers).mockImplementation((key) => {
      if (key === 'role:system.admin') {
        return [group('group:system:ops', 'Ops')];
      }
      return key === 'group:system:ops' ? [user('alice', 'Alice')] : [];
    });
    stored(user('alice', 'Alice'), user('bob', 'Bob'));
  });

  function changes(overrides: Partial<UserChanges> = {}): UserChanges {
    return {
      displayName: 'Alice',
      addRoles: [],
      removeRoles: [],
      addGroups: [],
      removeGroups: [],
      ...overrides,
    };
  }

  function nothingWritten() {
    expect(vi.mocked(changePassword)).not.toHaveBeenCalled();
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();
    expect(vi.mocked(removeMembers)).not.toHaveBeenCalled();
  }

  it.each([
    { what: 'the display name', change: { displayName: 'Mallory' } },
    { what: 'the email', change: { email: 'mallory@example.com' } },
    { what: 'the password', change: { password: 'hunter2' } },
    { what: 'the disabled flag', change: { disabled: true } },
  ])('keeps $what, and a membership sent along is not applied either', ({ change }) => {
    expect(() =>
      updateUser('user:system:alice', changes({ ...change, addRoles: ['role:editors'] })),
    ).toThrow('[user:system:alice] can only be modified by an administrator');
    nothingWritten();
  });

  it('joins another role without a write to the user itself, which the platform would refuse', () => {
    updateUser('user:system:alice', changes({ addRoles: ['role:editors'] }));

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:editors', ['user:system:alice']);
    expect(vi.mocked(modifyUser)).not.toHaveBeenCalled();
  });

  it.each([
    { what: 'joins the administrator role', change: { addRoles: ['role:system.admin' as const] } },
    {
      what: 'leaves the administrator role',
      change: { removeRoles: ['role:system.admin' as const] },
    },
    { what: 'joins a group that holds it', change: { addGroups: ['group:system:ops' as const] } },
    {
      what: 'leaves a group that holds it',
      change: { removeGroups: ['group:system:ops' as const] },
    },
  ])('no user $what, and nothing is written at all', ({ change }) => {
    expect(() =>
      updateUser('user:system:bob', changes({ displayName: 'Robert', ...change })),
    ).toThrow(
      /^Members of \[(role:system\.admin|group:system:ops)\] can only be changed by an administrator$/,
    );
    nothingWritten();
  });

  // ! XP finds `role:system.admin` under any case and refuses its members there, midway through the writes.
  it('does not join the administrator role under a key spelled in another case, and nothing is written', () => {
    stored(user('bob', 'Bob'), role('role:system.admin', 'Administrator'));

    expect(() =>
      updateUser(
        'user:system:bob',
        changes({ displayName: 'Bob', password: 'hunter2', addRoles: ['role:SYSTEM.ADMIN'] }),
      ),
    ).toThrow('Members of [role:system.admin] can only be changed by an administrator');
    nothingWritten();

    expect(() =>
      createUser('system', 'mallory', {
        displayName: 'Mallory',
        roles: ['role:SYSTEM.ADMIN'],
        groups: [],
      }),
    ).toThrow('Members of [role:system.admin] can only be changed by an administrator');
    expect(vi.mocked(createUserPrincipal)).not.toHaveBeenCalled();
  });

  // ! The walk reads as the caller, the platform as an administrator: a group the caller cannot read
  // ! answers no members, so alice is an administrator only the platform knows of.
  it('leaves no membership behind when the platform knows an administrator the walk could not see', () => {
    vi.mocked(getMembers).mockImplementation((key) =>
      key === 'role:system.admin' ? [group('group:system:ops', 'Ops')] : [],
    );
    vi.mocked(modifyUser).mockImplementation(() => {
      throw new Error('[user:system:alice] can only be modified by an administrator');
    });

    expect(() =>
      updateUser(
        'user:system:alice',
        changes({ displayName: 'Mallory', addRoles: ['role:editors'] }),
      ),
    ).toThrow('[user:system:alice] can only be modified by an administrator');
    expect(vi.mocked(addMembers)).not.toHaveBeenCalled();

    updateUser('user:system:alice', changes({ addRoles: ['role:editors'] }));

    expect(vi.mocked(addMembers)).toHaveBeenCalledWith('role:editors', ['user:system:alice']);
    expect(vi.mocked(modifyUser)).toHaveBeenCalledTimes(1);
  });

  it('is not created into a group that holds the role: no user is left behind without it', () => {
    expect(() =>
      createUser('system', 'mallory', {
        displayName: 'Mallory',
        roles: [],
        groups: ['group:system:ops'],
      }),
    ).toThrow('Members of [group:system:ops] can only be changed by an administrator');
    expect(vi.mocked(createUserPrincipal)).not.toHaveBeenCalled();
  });

  it('still writes the fields of every other user', () => {
    vi.mocked(modifyUser).mockImplementation(({ editor }) => editor(user('bob', 'Bob')));

    expect(updateUser('user:system:bob', changes({ displayName: 'Robert' })).displayName).toBe(
      'Robert',
    );
  });
});
