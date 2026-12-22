import { generateKid } from '/lib/publickey';
import {
  addMembers,
  changePassword,
  createUser as createUserPrincipal,
  findUsers,
  getMemberships,
  getPrincipal,
  getProfile,
  modifyProfile,
  modifyUser,
  removeMembers,
  type CreateUserParams,
  type GroupKey,
  type RoleKey,
  type User,
  type UserKey,
} from '/lib/xp/auth';

import {
  administratorOnlyKeys,
  requireChangeableMembers,
  requireModifiable,
} from '../auth/administrator';
import { callerKey } from '../auth/caller';
import { requireWritable, requireWritablePrincipals } from './id-provider-mode';
import { ADMIN_ROLE, isSystemUser, SUPER_USER, USER_KEY } from './principal.keys';
import {
  byName,
  canonicalKeys,
  clampCount,
  clampStart,
  toPrincipalItem,
  type PrincipalItem,
} from './principal.source';

export type UserSource = User;

/** The lists are typed keys because `user.fields` parses them: a group in a roles list never gets here. */
export type UserInput = {
  displayName: string;
  email?: string;
  password?: string;
  disabled?: boolean;
  roles: readonly RoleKey[];
  groups: readonly GroupKey[];
};

export type UserChanges = {
  displayName: string;
  email?: string;
  password?: string;
  /** Left out, the flag stays as it is. */
  disabled?: boolean;
  addRoles: readonly RoleKey[];
  removeRoles: readonly RoleKey[];
  addGroups: readonly GroupKey[];
  removeGroups: readonly GroupKey[];
};

/** One page of users, and how many the search matched in total. */
export type UserPage = {
  total: number;
  hits: User[];
};

/** The orders the list offers. An id, never a raw expression: `sort` is parsed, so it is injectable. */
export type UserSort = 'displayNameAsc' | 'displayNameDesc' | 'idProviderAsc' | 'idProviderDesc';

export type UserQuery = {
  start?: number;
  count?: number;
  search?: string;
  idProviders?: readonly string[];
  excludeIdProviders?: readonly string[];
  sort?: UserSort;
};

const DEFAULT_COUNT = 50;

/**
 * `displayName` and `_allText`, the pair XP itself searches principals on.
 * `findPrincipals` builds this expression in `PrincipalQueryNodeQueryTranslator`; `findUsers` takes a
 * raw constraint expression instead, so the same thing has to be written here. Both halves are kept:
 * `fulltext` matches whole words, `ngram` matches a prefix as it is typed.
 */
const SEARCH_FIELDS = '_allText,displayName';

/**
 * What `_allText` holds of a user, named one by one: `LIKE` is a wildcard over the plain string, and
 * `_allText` is indexed analyzed only. `login` is the node name, which is how it got in there.
 */
const INFIX_FIELDS = ['displayName', 'email', 'login'];

/**
 * Sort expressions, with the node path breaking ties.
 * ! The tie-break is what makes paging sound: over a partial order, two users sharing a display name can
 * ! swap places between requests, and a row then appears on two pages or on none.
 *
 * ! It has to be `_path`, and the reasoning is worth keeping because the obvious candidates both fail.
 * ! `principalKey` is declared in `PrincipalIndexConfigFactory` but **never written**: `toCreateNodeParams`
 * ! stores only `displayName`, `principalType`, `userStoreKey` and the type-specific fields, and index
 * ! config for an absent property produces no index item — so ordering by it is silently ignored
 * ! (`SortQueryBuilderFactory` sets `unmappedType`, so it does not even error). `_name` is written and
 * ! orderable (`NodeStoreDocumentFactory` indexes it `FULLTEXT`) but is only unique **within a provider**,
 * ! so two providers holding an `alice` leave the order partial again. `_path` is written `IndexConfig.PATH`
 * ! and is unique repo-wide, which makes the order total.
 *
 * Ordering is case-insensitive for free: `OrderByValueResolver` lowercases what it writes to `_orderby`.
 */
// ! An order named after one field groups by it: only `userStoreKey` flips with the direction, and the
// ! display name orders the users inside one group. It carries the provider's *name* — the display name
// ! is on the provider's own node, and a sort expression is a list of fields, so it cannot reach it.
const SORT_EXPRESSIONS: Record<UserSort, string> = {
  displayNameAsc: 'displayName ASC, _path ASC',
  displayNameDesc: 'displayName DESC, _path ASC',
  idProviderAsc: 'userStoreKey ASC, displayName ASC, _path ASC',
  idProviderDesc: 'userStoreKey DESC, displayName ASC, _path ASC',
};

export function listUsers({
  start,
  count,
  search,
  idProviders,
  excludeIdProviders,
  sort,
}: UserQuery): UserPage {
  if (idProviders?.length === 0) {
    return { total: 0, hits: [] };
  }

  const { total, hits } = findUsers({
    start: clampStart(start),
    count: clampCount(count, DEFAULT_COUNT),
    query: queryExpression(search, idProviders, excludeIdProviders),
    sort: SORT_EXPRESSIONS[sort ?? 'displayNameAsc'],
  });

  return { total, hits };
}

/**
 * How many of a provider's users a search matches, by the expression `listUsers` sends, which is what
 * keeps the Users filter's counts and its rows in agreement. `count: 0` asks for the total alone.
 */
export function countUsers(idProvider: string, search: string): number {
  return findUsers({ start: 0, count: 0, query: queryExpression(search, [idProvider]) }).total;
}

/** A page of the users `countUsers` counts. Ordered, since paging is sound only over a total order. */
export function listUserItems(
  idProvider: string,
  search: string,
  start: number,
  count: number,
): PrincipalItem[] {
  return findUsers({
    start,
    count,
    query: queryExpression(search, [idProvider]),
    sort: SORT_EXPRESSIONS.displayNameAsc,
  }).hits.map(toPrincipalItem);
}

/**
 * Null for a key no user answers to, which is a legitimate answer rather than a failure.
 *
 * Two guards, because one is not enough:
 *
 * ! The shape check keeps the field honest about *what* it answers for. `getPrincipal` answers for whatever
 * ! a key names, so `group:system:editors` would come back as a group and be served as a user — with its
 * ! memberships read as that user's.
 *
 * ! The `catch` keeps it honest about *failing*. This pattern is only a superset of what XP accepts:
 * ! `PrincipalKey.ofUser` validates the id through `ID_VALIDATOR`, which rejects spaces and HTML specials
 * ! among others, and **throws** rather than returning nothing. Replicating that charset here would be a
 * ! second copy to keep in step, so the throw is caught instead — a key the platform will not parse names
 * ! no user, which is exactly what null says.
 */
export function getUser(key: string): User | null {
  if (!USER_KEY.test(key)) {
    return null;
  }

  try {
    return getPrincipal(key as UserKey);
  } catch {
    return null;
  }
}

/**
 * The user holding an email in a provider, or null when none does.
 *
 * XP keeps an email unique per provider, not across them, so the provider is part of the question. The
 * index normalises string values on both sides of `=`, so the match is already trimmed and case-blind.
 */
export function findUserByEmail(idProvider: string, email: string): User | null {
  const address = email.trim();

  if (idProvider.length === 0 || address.length === 0) {
    return null;
  }

  const { hits } = findUsers({
    start: 0,
    count: 1,
    query: `userStoreKey="${escapeQueryValue(idProvider)}" AND email="${escapeQueryValue(address)}"`,
  });

  return hits[0] ?? null;
}

export type PublicKeyItem = {
  kid: string;
  publicKey?: string;
  label?: string;
  creationTime?: string;
};

type PublicKeyProfile = {
  publicKeys?: PublicKeyItem | PublicKeyItem[];
};

export function listUserPublicKeys(key: UserKey): PublicKeyItem[] {
  return toPublicKeys(getProfile<PublicKeyProfile>({ key })?.publicKeys);
}

function toPublicKeys(keys?: PublicKeyItem | PublicKeyItem[]): PublicKeyItem[] {
  if (keys == null) {
    return [];
  }

  return Array.isArray(keys) ? keys : [keys];
}

export function listUserRoles(key: UserKey, transitive: boolean): PrincipalItem[] {
  return membershipsOf(key, 'role', transitive);
}

export function listUserGroups(key: UserKey, transitive: boolean): PrincipalItem[] {
  return membershipsOf(key, 'group', transitive);
}

export function addPublicKey(given: string, publicKey: string, label?: string): PublicKeyItem {
  const key = requireUser(given).key;
  requireNotSystemUser(key, 'public keys');
  requireWritablePrincipals([key], 'user');

  const kid = generateKid(publicKey);

  const profile = modifyProfile<PublicKeyProfile>({
    key,
    editor: (current) => {
      const stored = toPublicKeys(current?.publicKeys);

      if (stored.some((stored_) => stored_.kid === kid)) {
        throw new Error(`A public key with id [${kid}] is already stored for [${key}]`);
      }

      return {
        ...current,
        publicKeys: [...stored, { kid, publicKey, label, creationTime: new Date().toISOString() }],
      };
    },
  });

  const written = toPublicKeys(profile?.publicKeys).find((stored) => stored.kid === kid);

  if (written === undefined) {
    throw new Error(`The public key was not stored for [${key}]`);
  }

  return written;
}

export function removePublicKey(given: string, kid: string): boolean {
  const key = requireUser(given).key;
  requireNotSystemUser(key, 'public keys');
  requireWritablePrincipals([key], 'user');

  const profile = modifyProfile<PublicKeyProfile>({
    key,
    editor: (current) => ({
      ...current,
      publicKeys: toPublicKeys(current?.publicKeys).filter((stored) => stored.kid !== kid),
    }),
  });

  if (profile == null) {
    throw new Error(`No user answers to [${key}]`);
  }

  return !toPublicKeys(profile.publicKeys).some((stored) => stored.kid === kid);
}

export function createUser(idProvider: string, name: string, input: UserInput): User {
  requireWritable(idProvider, 'user');
  const roles = canonicalKeys(input.roles);
  const groups = canonicalKeys(input.groups);
  requireWritablePrincipals(groups, 'group');
  if (roles.length + groups.length > 0) {
    requireChangeableMembers(administratorOnlyKeys(), [...roles, ...groups]);
  }

  // ! Every refusal this function owns comes before the first write. There is no transaction around the
  // ! principal, the password and the memberships, so a password refused after `createUserPrincipal` would
  // ! leave a passwordless user behind under a name the retry can no longer use.
  const password = input.password != null && input.password.length > 0 ? input.password : undefined;
  if (password !== undefined) {
    requirePassword(password);
  }

  // ! `disabled` goes in with the principal, so a user created disabled is never briefly able to log in.
  // ! `@enonic-types/lib-auth` 8.1 predates the parameter (enonic/xp#12486), hence the widened type.
  const params: CreateUserParams & { disabled?: boolean } = {
    idProvider,
    name,
    displayName: input.displayName,
    email: input.email,
    disabled: input.disabled === true,
  };
  const user = createUserPrincipal(params);

  if (password !== undefined) {
    changePassword({ userKey: user.key, password });
  }

  applyMemberships(user.key, roles, [], groups, []);

  return user;
}

export function updateUser(given: string, changes: UserChanges): User {
  const current = requireUser(given);
  // ! The key the platform keeps, not the one the request spelled: see `canonicalKeys`.
  const key = current.key;
  const addRoles = canonicalKeys(changes.addRoles);
  const removeRoles = canonicalKeys(changes.removeRoles);
  const addGroups = canonicalKeys(changes.addGroups);
  const removeGroups = canonicalKeys(changes.removeGroups);

  const togglesDisabled =
    changes.disabled != null && changes.disabled !== (current.disabled === true);
  const changesProfile = togglesDisabled || changesDisplayNameOrEmail(current, changes);
  const changesFields = changes.password != null || changesProfile;

  // ! A remote user's memberships are still XP's: they live on the role and on the group, where the Roles
  // ! section and the Group dialog write them too. Only the user's own fields and credentials are the
  // ! remote system's, so those are what a locked provider refuses. `updateGroup` reasons the same way.
  if (changesFields) {
    requireWritablePrincipals([key], 'user');
  }
  requireWritablePrincipals([...addGroups, ...removeGroups], 'group');

  // ! The platform refuses this one mid-write, in `removeRelationship`; refusing it here first keeps the
  // ! password and the other memberships from applying before it does. `role.source` does the same.
  if (key === SUPER_USER && removeRoles.includes(ADMIN_ROLE)) {
    throw new Error(`Cannot remove [${SUPER_USER}] from [${ADMIN_ROLE}]`);
  }

  // Memberships stay open: #2793 settles them apart from the fields and credentials refused here.
  if (changes.password != null || changesDisplayNameOrEmail(current, changes)) {
    requireNotSystemUser(key, 'password, display name or email');
  }
  // ! The platform never lets su or anonymous be disabled, nor modified at all.
  if (togglesDisabled) {
    requireNotSystemUser(key, 'disabled state');
  }
  // ! An administrator who disables their own account stays signed in until they sign out, and then
  // ! cannot come back until another administrator lets them.
  if (togglesDisabled && changes.disabled === true && key === callerKey()) {
    throw new Error(`Cannot disable [${key}]: it is the user making the change`);
  }

  // ! A user who holds the administrator role is an administrator's to change: the fields, the password
  // ! and the disabled flag. Which other roles and groups such a user is in stays open — the platform
  // ! guards a member list by its holder, so only the lists of the role and of the groups holding it
  // ! are closed, for every user alike.
  const adminOnly = administratorOnlyKeys();
  if (changesFields) {
    requireModifiable(adminOnly, [key]);
  }
  requireChangeableMembers(adminOnly, [...addRoles, ...removeRoles, ...addGroups, ...removeGroups]);

  // ! The order of the three writes is the last guard. The platform checks who may change a user on the
  // ! password and on `modifyUser`, and reads the memberships for it as an administrator — so it sees an
  // ! administrator `administratorOnlyKeys` could not, one held through a group the caller cannot read.
  // ! With the memberships last, that refusal, like one for an email already taken, leaves none applied.
  if (changes.password != null) {
    requirePassword(changes.password);

    changePassword({
      userKey: key,
      password: changes.password.length > 0 ? changes.password : null,
    });
  }

  // ! No field moved, no `modifyUser`: the platform refuses even a write that changes nothing on su and
  // ! anonymous (enonic/xp#12486) and on an administrator for a caller who is not one (enonic/xp#12615),
  // ! and every guard above has already refused the edits that would have moved one of theirs.
  const user = changesProfile ? writeProfile(key, changes) : undefined;

  applyMemberships(key, addRoles, removeRoles, addGroups, removeGroups);

  return user ?? getUser(key) ?? current;
}

// *
// * Helpers
// *

/**
 * ! Escapes a value for a query-DSL string literal, and is the only place that does.
 *
 * ! The grammar reads string literals with jparsec's double-quote tokenizer, which honours backslash
 * ! escapes — so a backslash and a double quote are what have to be escaped, backslash first or the
 * ! second pass would escape the escapes. app-users interpolates the search box straight into the
 * ! expression (`textQuery` in its `lib/principals.js`), where one typed `"` produces an unparseable
 * ! query; that is the bug this exists to not repeat.
 */
export function escapeQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * The constraint expression: the search, the provider filter, the provider exclusion, or any of them.
 *
 * `findUsers` adds only `principalType = USER` of its own (`UserQueryNodeQueryTranslator`), so every
 * other narrowing belongs here. The provider lives on the node under its old name, `userStoreKey`.
 */
function queryExpression(
  search?: string,
  idProviders?: readonly string[],
  excludeIdProviders?: readonly string[],
): string {
  const parts: string[] = [];

  const searched = searchExpression(search ?? '');
  if (searched !== undefined) {
    parts.push(searched);
  }

  // Several providers are an OR of the same constraint, so the filter can tick more than one, as the
  // client-side filters of the other sections do.
  const providers = named(idProviders);
  if (providers.length > 0) {
    const constraints = providers
      .map((provider) => `userStoreKey="${escapeQueryValue(provider)}"`)
      .join(' OR ');
    parts.push(providers.length === 1 ? constraints : `(${constraints})`);
  }

  // An exclusion is an AND of `!=`: the Users section keeps the system store out whatever else narrows
  // the query, since its users are served by the Service Accounts section instead.
  named(excludeIdProviders).forEach((provider) => {
    parts.push(`userStoreKey!="${escapeQueryValue(provider)}"`);
  });

  return parts.join(' AND ');
}

const PHRASE = /"([^"]*)"/g;

// ! `fulltext` and `ngram` take the text whole, so a quoted phrase and the `|` and `-` operators keep
// ! their meaning. `LIKE` is the only match inside a word, case-blind but not diacritic-blind: every
// ! unquoted word is required as one, and a phrase beside them through `ngram`, which `LIKE` cannot read.
function searchExpression(search: string): string | undefined {
  // An empty phrase matches nothing in the analyzed clauses, so it never reaches them.
  const needle = search
    .replace(PHRASE, (phrase, quoted: string) => (quoted.trim().length > 0 ? phrase : ' '))
    .trim();
  const phrases = needle.match(PHRASE) ?? [];
  // A quote left without its pair ends a word, as it does for the analyzed clauses and the client.
  const fragments = needle
    .replace(PHRASE, ' ')
    .replace(/"/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map(fragmentExpression);

  if (phrases.length + fragments.length === 0) {
    return undefined;
  }

  const args = `"${SEARCH_FIELDS}","${escapeQueryValue(needle)}","AND"`;
  const analyzed = `fulltext(${args}) OR ngram(${args})`;
  // Phrases alone are what the analyzed clauses already ask.
  // ! A negated phrase is theirs alone too: required here, it would bring back the rows it excludes.
  if (fragments.length === 0 || needle.includes('-"')) {
    return `(${analyzed})`;
  }

  const required = [
    ...phrases.map((phrase) => `ngram("${SEARCH_FIELDS}","${escapeQueryValue(phrase)}","AND")`),
    ...fragments.map((fragment) => `(${fragment})`),
  ];
  const infix = required.length === 1 ? fragments[0] : `(${required.join(' AND ')})`;

  return `(${analyzed} OR ${infix})`;
}

function fragmentExpression(term: string): string {
  const pattern = `"*${escapeQueryValue(escapeWildcards(term))}*"`;

  return INFIX_FIELDS.map((field) => `${field} LIKE ${pattern}`).join(' OR ');
}

// A typed `*` or `?` is text, not a pattern; the backslash is the wildcard query's own escape.
function escapeWildcards(value: string): string {
  return value.replace(/[\\*?]/g, '\\$&');
}

function named(providers?: readonly string[]): readonly string[] {
  return (providers ?? []).filter((provider) => provider.length > 0);
}

// Both sides trimmed: the client trims what it sends, and a value a remote system stored may not be.
function changesDisplayNameOrEmail(current: User, changes: UserChanges): boolean {
  return (
    changes.displayName.trim() !== current.displayName.trim() ||
    (changes.email ?? '').trim() !== (current.email ?? '').trim()
  );
}

function writeProfile(key: UserKey, changes: UserChanges): User {
  const user = modifyUser({
    key,
    editor: (current) => ({
      ...current,
      displayName: changes.displayName,
      email: changes.email ?? '',
      ...(changes.disabled == null ? {} : { disabled: changes.disabled }),
    }),
  });

  if (user == null) {
    throw new Error(`No user answers to [${key}]`);
  }

  return user;
}

function requireUser(key: string): User {
  const user = getUser(key);
  if (user == null) {
    throw new Error(`No user answers to [${key}]`);
  }

  return user;
}

function requireNotSystemUser(key: string, what: string): void {
  if (isSystemUser(key)) {
    throw new Error(`Cannot change the ${what} of [${key}]: the platform owns it`);
  }
}

function requirePassword(password: string): void {
  if (/\s/.test(password)) {
    throw new Error('A password cannot contain whitespace');
  }
}

function applyMemberships(
  key: UserKey,
  addRoles: readonly RoleKey[],
  removeRoles: readonly RoleKey[],
  addGroups: readonly GroupKey[],
  removeGroups: readonly GroupKey[],
): void {
  addRoles.forEach((role) => addMembers(role, [key]));
  removeRoles.forEach((role) => removeMembers(role, [key]));
  addGroups.forEach((group) => addMembers(group, [key]));
  removeGroups.forEach((group) => removeMembers(group, [key]));
}

function membershipsOf(key: UserKey, type: 'role' | 'group', transitive: boolean): PrincipalItem[] {
  return getMemberships(key, transitive)
    .filter((membership) => membership.type === type)
    .map(toPrincipalItem)
    .sort((a, b) => byName(a.displayName, b.displayName));
}
