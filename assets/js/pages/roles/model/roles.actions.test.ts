import { afterEach, describe, expect, it } from 'vite-plus/test';

import type { Role } from '../../../entities/principal';
import { $roleEditor, closeRoleEditor } from '../../../features/role-editor';
import type { ActionContext, SectionAction } from '../../../widgets/browse-toolbar/actions';
import { rolesDeletion } from './deletion.store';
import { ROLE_ACTIONS } from './roles.actions';

const systemRole: Role = {
  type: 'role',
  key: 'role:system.admin',
  displayName: 'Administrator',
  modifiedTime: '2026-07-21T08:05:00Z',
};
const customRole: Role = {
  type: 'role',
  key: 'role:store.manager',
  displayName: 'Store Manager',
  modifiedTime: '2026-07-21T08:05:00Z',
};

function context(overrides: Partial<ActionContext<Role>> = {}): ActionContext<Role> {
  return { selected: [], active: undefined, ...overrides };
}

function action(id: string): SectionAction<Role> {
  const found = ROLE_ACTIONS.find((candidate) => candidate.id === id);
  if (!found) {
    throw new Error(`No role action with id ${id}`);
  }
  return found;
}

afterEach(() => {
  closeRoleEditor();
  rolesDeletion.close();
});

describe('role actions', () => {
  it('offers new and delete in that order', () => {
    expect(ROLE_ACTIONS.map(({ id }) => id)).toEqual(['new', 'delete']);
  });
});

describe('what an action opens', () => {
  it('opens the editor with no role to create one', () => {
    void action('new').run(context());

    expect($roleEditor.get()).toMatchObject({ open: true, mode: 'create' });
  });

  it('confirms a delete against every target, not only the first', () => {
    const second: Role = { ...customRole, key: 'role:store.clerk', displayName: 'Store Clerk' };

    void action('delete').run(context({ selected: [customRole, second] }));

    expect(rolesDeletion.$payload.get()).toEqual([customRole, second]);
  });

  it('leaves the editor closed when a delete is confirmed', () => {
    void action('delete').run(context({ active: customRole }));

    expect($roleEditor.get().open).toBe(false);
  });
});

describe('new role', () => {
  it('needs no selection', () => {
    expect(action('new').enabled(context())).toBe(true);
  });
});

describe('delete role', () => {
  it('needs a target', () => {
    expect(action('delete').enabled(context())).toBe(false);
  });

  it('takes the active row when nothing is ticked', () => {
    expect(action('delete').enabled(context({ active: customRole }))).toBe(true);
    expect(action('delete').enabled(context({ active: systemRole }))).toBe(false);
  });

  it('deletes one or more roles an administrator created', () => {
    expect(action('delete').enabled(context({ selected: [customRole] }))).toBe(true);
    expect(action('delete').enabled(context({ selected: [customRole, customRole] }))).toBe(true);
  });

  it('refuses as soon as one platform-owned role is a target', () => {
    expect(action('delete').enabled(context({ selected: [systemRole] }))).toBe(false);
    expect(action('delete').enabled(context({ selected: [customRole, systemRole] }))).toBe(false);
  });
});
