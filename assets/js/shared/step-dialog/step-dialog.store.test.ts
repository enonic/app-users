import { atom } from 'nanostores';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import type { FieldErrors } from '../form';
import { createStepDialogStore, MAIN_VIEW, type StepDialogExternal } from './step-dialog.store';
import { defineSteps } from './steps';

type Field = 'name' | 'displayName' | 'email';
type Form = {
  name: string;
  displayName: string;
  email: string;
  members: readonly string[];
  nameEdited: boolean;
};
type Entity = { key: string; displayName: string; members: readonly string[] };

const STEPS = defineSteps<'general' | 'members' | 'summary', Field>({
  general: { title: 'dialog.general', fields: ['name', 'displayName', 'email'] },
  members: { title: 'dialog.members', fields: [] },
  summary: { title: 'dialog.summary', fields: [] },
});

const ALICE: Entity = { key: 'alice', displayName: 'Alice', members: ['bob'] };

const $external = atom<StepDialogExternal<Field>>({ errors: {}, busy: [] });

let resets = 0;

const store = createStepDialogStore<'general' | 'members' | 'summary', Field, Form, Entity>({
  steps: STEPS,
  titleKey: 'dialog.create',
  initialForm: (payload) =>
    payload.mode === 'create'
      ? { name: '', displayName: '', email: '', members: [], nameEdited: false }
      : {
          name: payload.entity.key,
          displayName: payload.entity.displayName,
          email: '',
          members: [],
          nameEdited: true,
        },
  validate: (form, { mode }) => {
    const errors: FieldErrors<Field> = {};
    if (form.displayName.length === 0) {
      errors.displayName = 'dialog.displayNameRequired';
    }
    if (mode === 'create' && form.name.length === 0) {
      errors.name = 'dialog.nameRequired';
    }
    return errors;
  },
  same: (saved, edited) =>
    saved.displayName === edited.displayName &&
    saved.email === edited.email &&
    [...saved.members].sort().join() === [...edited.members].sort().join(),
  next: (previous, patched, { mode }) =>
    mode === 'create' && patched.name === previous.name && !patched.nameEdited
      ? { ...patched, name: patched.displayName.toLowerCase().replace(/\s+/g, '.') }
      : { ...patched, nameEdited: patched.nameEdited || patched.name !== previous.name },
  $external,
  reset: () => {
    resets += 1;
  },
});

afterEach(() => {
  store.close();
  $external.set({ errors: {}, busy: [] });
  resets = 0;
});

describe('open', () => {
  it('opens the whole wizard at its first step', () => {
    store.open({ mode: 'create' });

    const { open, mode, layout, step, entity } = store.$state.get();

    expect({ open, mode, layout, step, entity }).toEqual({
      open: true,
      mode: 'create',
      layout: 'wizard',
      step: 'general',
      entity: undefined,
    });
  });

  it('seeds an edit from the entity, with nothing to save until something changes', () => {
    store.open({ mode: 'edit', entity: ALICE });

    const { form, saved, entity } = store.$state.get();

    expect(entity).toBe(ALICE);
    expect(form.name).toBe('alice');
    expect(saved).toEqual(form);
    expect(store.$changed.get()).toBe(false);
  });

  it('resets what the feature keeps beside the form, on open and on close', () => {
    store.open({ mode: 'create' });
    store.close();

    expect(resets).toBe(2);
  });
});

describe('openAt', () => {
  it('opens one step of an existing entity alone', () => {
    store.openAt(ALICE, 'members', ALICE.displayName);

    const { open, mode, layout, step, title, entity } = store.$state.get();

    expect({ open, mode, layout, step, title }).toEqual({
      open: true,
      mode: 'edit',
      layout: 'step',
      step: 'members',
      title: 'Alice',
    });
    expect(entity).toBe(ALICE);
  });

  it('shows what the stored entity already fails on the step it opens, from the start', () => {
    store.openAt(ALICE, 'general', ALICE.displayName);
    expect([...store.$state.get().visited]).toEqual(['name', 'displayName', 'email']);

    store.close();
    store.open({ mode: 'create' });
    expect(store.$state.get().visited.size).toBe(0);
  });

  it('leaves the wizard and its heading behind it, so the next open walks every step again', () => {
    store.openAt(ALICE, 'members', ALICE.displayName);
    store.close();
    store.open({ mode: 'create' });

    expect(store.$state.get()).toMatchObject({ layout: 'wizard', title: '#dialog.create#' });
  });
});

describe('openView and closeView', () => {
  it('shows a form in place of the steps, which stay as they were', () => {
    store.openAt(ALICE, 'members', ALICE.displayName);
    store.update({ displayName: 'Alice Cooper' });
    store.openView('config');

    const { open, layout, view, step, form } = store.$state.get();

    expect({ open, layout, view, step }).toEqual({
      open: true,
      layout: 'step',
      view: 'config',
      step: 'members',
    });
    expect(form.displayName).toBe('Alice Cooper');
  });

  it('returns to the steps with nothing left of what the view reported', () => {
    store.open({ mode: 'create' });
    store.openView('config');
    store.setViewDirty(true);
    store.closeView();

    expect(store.$state.get()).toMatchObject({ open: true, view: MAIN_VIEW, viewDirty: false });
  });

  it('opens a view clean, whatever the one before it reported', () => {
    store.open({ mode: 'create' });
    store.openView('config');
    store.setViewDirty(true);
    store.openView('key');

    expect(store.$state.get()).toMatchObject({ view: 'key', viewDirty: false });
  });

  it('keeps a dirty view out of what the dialog itself would lose', () => {
    store.open({ mode: 'create' });
    store.openView('config');
    store.setViewDirty(true);

    expect(store.$dirty.get()).toBe(false);
  });

  it('starts every open on the main view, another left open or not', () => {
    store.open({ mode: 'create' });
    store.openView('config');
    store.setViewDirty(true);
    store.close();
    expect(store.$state.get()).toMatchObject({ view: MAIN_VIEW, viewDirty: false });

    store.open({ mode: 'create' });
    store.openView('config');
    store.openAt(ALICE, 'members', ALICE.displayName);
    expect(store.$state.get().view).toBe(MAIN_VIEW);
  });
});

describe('update', () => {
  it('stores what `next` settles the patched form to', () => {
    store.open({ mode: 'create' });
    store.update({ displayName: 'Store Manager' });

    expect(store.$state.get().form.name).toBe('store.manager');
  });

  it('hands `next` the previous form and the mode', () => {
    store.open({ mode: 'create' });
    store.update({ name: 'boss' });
    store.update({ displayName: 'Store Manager' });
    expect(store.$state.get().form.name).toBe('boss');

    store.open({ mode: 'edit', entity: ALICE });
    store.update({ displayName: 'Alice Cooper' });
    expect(store.$state.get().form.name).toBe('alice');
    expect(store.$changed.get()).toBe(true);
  });
});

describe('seed', () => {
  it('joins the baseline as well as the form, once', () => {
    store.open({ mode: 'edit', entity: ALICE });
    store.seed({ members: ['bob'] });
    store.seed({ members: ['carol'] });

    const { form, saved, seeded } = store.$state.get();

    expect(seeded).toBe(true);
    expect(form.members).toEqual(['bob']);
    expect(saved.members).toEqual(['bob']);
    expect(store.$changed.get()).toBe(false);
  });

  it('keeps what the user picked while the read was in flight, through merge', () => {
    store.open({ mode: 'edit', entity: ALICE });
    store.update({ members: ['dave'] });
    store.seed({ members: ['bob'] }, (seeded, current) => ({
      members: [...(seeded.members ?? []), ...current.members],
    }));

    const { form, saved } = store.$state.get();

    expect(form.members).toEqual(['bob', 'dave']);
    expect(saved.members).toEqual(['bob']);
    expect(store.$changed.get()).toBe(true);
  });
});

describe('$dirty and $changed', () => {
  it('counts a create as changed from the start, and dirty once a field is touched', () => {
    store.open({ mode: 'create' });

    expect(store.$changed.get()).toBe(true);
    expect(store.$dirty.get()).toBe(false);

    store.update({ displayName: 'Alice' });

    expect(store.$dirty.get()).toBe(true);
  });

  it('counts an edit as neither until it differs from what was saved', () => {
    store.open({ mode: 'edit', entity: ALICE });

    expect(store.$dirty.get()).toBe(false);
    expect(store.$changed.get()).toBe(false);

    store.update({ email: 'alice@example.com' });

    expect(store.$dirty.get()).toBe(true);
    expect(store.$changed.get()).toBe(true);
  });

  it('takes a seed as baseline, not as dirt', () => {
    store.open({ mode: 'create' });
    store.seed({ members: ['bob'] });

    expect(store.$dirty.get()).toBe(false);
  });
});

describe('$errors and $stepLocks', () => {
  it('merges an external error onto a field the local validation accepted', () => {
    store.open({ mode: 'create' });
    store.update({ displayName: 'Alice' });
    $external.set({ errors: { name: 'dialog.nameTaken' }, busy: [] });

    expect(store.$errors.get()).toEqual({ name: 'dialog.nameTaken' });
    expect(store.$stepLocks.get().members).toBe(true);
  });

  it('lets a local message stand over an external one on the same field', () => {
    store.open({ mode: 'create' });
    $external.set({ errors: { name: 'dialog.nameTaken' }, busy: [] });

    expect(store.$errors.get().name).toBe('dialog.nameRequired');
  });

  it('holds the later steps back while an external rule is still checking', () => {
    store.open({ mode: 'create' });
    store.update({ displayName: 'Alice' });
    $external.set({ errors: {}, busy: ['name'] });

    expect(store.$errors.get()).toEqual({});
    expect(store.$stepLocks.get()).toEqual({ general: false, members: true, summary: true });
  });
});

describe('$unanswered', () => {
  it('names the first step with an error in the wizard', () => {
    store.open({ mode: 'create' });
    store.goToStep('summary');

    expect(store.$unanswered.get()).toBe('general');
  });

  it('looks only at the step on screen when one step is shown alone', () => {
    store.openAt({ ...ALICE, displayName: '' }, 'members', 'Alice');

    expect(store.$errors.get()).toEqual({ displayName: 'dialog.displayNameRequired' });
    expect(store.$unanswered.get()).toBeUndefined();

    store.openAt({ ...ALICE, displayName: '' }, 'general', 'Alice');

    expect(store.$unanswered.get()).toBe('general');
  });
});

describe('markVisited', () => {
  it('collects the fields the user has been through', () => {
    store.open({ mode: 'create' });
    store.markVisited('name');
    store.markVisited('name');
    store.markVisited('email');

    expect([...store.$state.get().visited]).toEqual(['name', 'email']);
  });
});
