import { atom, computed, map, type MapStore, type ReadableAtom } from 'nanostores';

import type { FieldErrors } from '../form';
import { i18n } from '../i18n';
import type { Steps } from './steps';

export type StepDialogMode = 'create' | 'edit';

/** `wizard` walks every step; `step` shows one alone, with Cancel and Save in place of the stepper. */
export type StepDialogLayout = 'wizard' | 'step';

/** The view every open starts on: the steps themselves. */
export const MAIN_VIEW = 'main';

export type StepDialogPayload<Entity> = { mode: 'create' } | { mode: 'edit'; entity: Entity };

/**
 * `title` is the heading as rendered: the create title resolved at open, or the name an edit was opened
 * with. `saved` is the form as the server last answered it, what an edit diffs against. `seeded` says
 * whether the part of the baseline that arrives after the open has, so it is taken once. `view` names
 * the content the dialog shows: the steps, or a form a step opened in their place.
 */
export type StepDialogState<Step extends string, Field extends string, Form, Entity> = {
  open: boolean;
  mode: StepDialogMode;
  layout: StepDialogLayout;
  view: string;
  viewDirty: boolean;
  step: Step;
  title: string;
  form: Form;
  saved: Form;
  entity?: Entity;
  seeded: boolean;
  visited: ReadonlySet<Field>;
  saving: boolean;
};

/** What a rule outside the form reports: errors of its own, and the fields it has no verdict on yet. */
export type StepDialogExternal<Field extends string> = {
  errors: FieldErrors<Field>;
  busy: readonly Field[];
};

/**
 * The domain, injected. `titleKey` is the create heading and that alone — a phrase key, since this runs
 * at module scope; an edit is headed by the name `openAt` is handed. `next` settles a patched form before
 * it is stored — a name derived from the display name is the case. `same` is what makes an edit worth
 * sending. `reset` runs on every open and close, for what the feature keeps beside the form.
 */
export type StepDialogOptions<Step extends string, Field extends string, Form, Entity> = {
  steps: Steps<Step, Field>;
  titleKey: string;
  initialForm: (payload: StepDialogPayload<Entity>) => Form;
  validate: (form: Form, context: { mode: StepDialogMode; entity?: Entity }) => FieldErrors<Field>;
  same: (saved: Form, edited: Form) => boolean;
  next?: (previous: Form, patched: Form, context: { mode: StepDialogMode }) => Form;
  $external?: ReadableAtom<StepDialogExternal<Field>>;
  reset?: () => void;
};

/**
 * `open` is headed by the create title unless handed another phrase key. `openAt` shows one step of an
 * existing entity alone, headed by the text it is handed; a create needs every step. `seed` takes the
 * late part of the baseline once, into `saved` as well as `form`; `merge` keeps what the user picked
 * while the read was in flight, otherwise the seed wins. `openView` shows a form in place of the steps,
 * which stay as they were for `closeView` to return to.
 */
export type StepDialogStore<Step extends string, Field extends string, Form, Entity> = {
  steps: Steps<Step, Field>;
  $state: MapStore<StepDialogState<Step, Field, Form, Entity>>;
  $errors: ReadableAtom<FieldErrors<Field>>;
  $stepLocks: ReadableAtom<Record<Step, boolean>>;
  $unanswered: ReadableAtom<Step | undefined>;
  $dirty: ReadableAtom<boolean>;
  $changed: ReadableAtom<boolean>;
  open: (payload: StepDialogPayload<Entity>, titleKey?: string) => void;
  openAt: (entity: Entity, step: Step, title: string) => void;
  close: () => void;
  goToStep: (step: Step) => void;
  openView: (view: string) => void;
  closeView: () => void;
  setViewDirty: (dirty: boolean) => void;
  update: (patch: Partial<Form>) => void;
  seed: (
    patch: Partial<Form>,
    merge?: (seeded: Partial<Form>, current: Form) => Partial<Form>,
  ) => void;
  markVisited: (field: Field) => void;
  beginSave: () => void;
  endSave: () => void;
};

const NOTHING_EXTERNAL: StepDialogExternal<never> = { errors: {}, busy: [] };

/** A feature calls this once at module level and re-exports the pieces under its own names. */
export function createStepDialogStore<Step extends string, Field extends string, Form, Entity>({
  steps,
  titleKey,
  initialForm,
  validate,
  same,
  next = (_previous, patched) => patched,
  $external = atom(NOTHING_EXTERNAL),
  reset,
}: StepDialogOptions<Step, Field, Form, Entity>): StepDialogStore<Step, Field, Form, Entity> {
  type State = StepDialogState<Step, Field, Form, Entity>;

  const firstStep = steps.order[0];
  if (firstStep === undefined) {
    throw new Error('A step dialog needs at least one step');
  }

  const initial: State = {
    open: false,
    mode: 'create',
    layout: 'wizard',
    view: MAIN_VIEW,
    viewDirty: false,
    step: firstStep,
    title: '',
    form: initialForm({ mode: 'create' }),
    saved: initialForm({ mode: 'create' }),
    seeded: false,
    visited: new Set(),
    saving: false,
  };

  const $state = map<State>({ ...initial });

  // ! An external error never overrules a local one on the same field: the local message is the one to act on.
  const $errors = computed([$state, $external], ({ form, mode, entity }, external) => {
    const errors = validate(form, { mode, entity });

    for (const [field, key] of Object.entries(external.errors) as [Field, string][]) {
      if (errors[field] === undefined) {
        errors[field] = key;
      }
    }

    return errors;
  });

  const $stepLocks = computed([$errors, $external], (errors, external) =>
    steps.locked(errors, external.busy),
  );

  // ! In the `'step'` layout only the step on screen gates: a field on another is out of the user's reach, and
  // ! an edit sends it back as the entity holds it.
  const $unanswered = computed([$state, $errors], ({ layout, step }, errors) => {
    if (layout === 'wizard') {
      return steps.firstWithError(errors);
    }

    return steps.hasError(errors, step) ? step : undefined;
  });

  // Dirty is what closing would lose; changed is what a save would write, which a create always has.
  const $dirty = computed($state, ({ saved, form }) => !same(saved, form));
  const $changed = computed([$state, $dirty], ({ mode }, dirty) => mode === 'create' || dirty);

  return {
    steps,
    $state,
    $errors,
    $stepLocks,
    $unanswered,
    $dirty,
    $changed,

    open(payload, key = titleKey) {
      const form = initialForm(payload);

      reset?.();

      $state.set({
        ...initial,
        open: true,
        mode: payload.mode,
        title: i18n(key),
        entity: payload.mode === 'edit' ? payload.entity : undefined,
        form,
        saved: form,
      });
    },

    openAt(entity, step, title) {
      const form = initialForm({ mode: 'edit', entity });

      reset?.();

      $state.set({
        ...initial,
        open: true,
        mode: 'edit',
        layout: 'step',
        step,
        title,
        entity,
        form,
        saved: form,
        visited: new Set(steps.fields[step]),
      });
    },

    close() {
      reset?.();
      $state.set({ ...initial });
    },

    goToStep(step) {
      $state.setKey('step', step);
    },

    openView(view) {
      $state.set({ ...$state.get(), view, viewDirty: false });
    },

    closeView() {
      $state.set({ ...$state.get(), view: MAIN_VIEW, viewDirty: false });
    },

    setViewDirty(dirty) {
      $state.setKey('viewDirty', dirty);
    },

    update(patch) {
      const state = $state.get();

      $state.setKey('form', next(state.form, { ...state.form, ...patch }, { mode: state.mode }));
    },

    // ! Into `saved` too: a seeded member the user never touched is not an addition.
    seed(patch, merge = (seeded) => seeded) {
      const state = $state.get();

      if (state.seeded) {
        return;
      }

      $state.set({
        ...state,
        seeded: true,
        form: { ...state.form, ...merge(patch, state.form) },
        saved: { ...state.saved, ...patch },
      });
    },

    markVisited(field) {
      const { visited } = $state.get();

      if (!visited.has(field)) {
        $state.setKey('visited', new Set([...visited, field]));
      }
    },

    beginSave() {
      $state.setKey('saving', true);
    },

    endSave() {
      $state.setKey('saving', false);
    },
  };
}
