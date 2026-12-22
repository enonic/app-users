import { ActionDialog, type FooterQuestion, useCloseGuard } from '@enonic/ui-kit';
import { useStore } from '@nanostores/preact';
import type { ComponentType } from 'preact';
import { useRef } from 'preact/hooks';
import type { ReactNode } from 'react';

import { useI18n } from '../i18n';
import { useDialogLayer } from '../ui/dialogs/dialog-stack';
import { MAIN_VIEW, type StepDialogStore } from './step-dialog.store';
import { StepDialogMainContent } from './StepDialogMainContent';

/** What the dialog hands a view: the view renders its own `ActionDialog.Content`, and its footer asks. */
export type StepDialogViewProps = {
  /** The dirty-close question, while it is being asked. */
  question: FooterQuestion | undefined;
  /** Leaves the view, asking first while it is dirty. */
  onCancel: () => void;
};

export type StepDialogProps<Step extends string, Field extends string, Form, Entity> = {
  /** The feature's store: the steps, the form, and which view is shown. */
  store: StepDialogStore<Step, Field, Form, Entity>;
  /** The icon beside the title. */
  glyph: ReactNode;
  /** The content of each step; the main view wraps it in `StepContent` and locks it. */
  panels: Record<Step, ComponentType>;
  /** Forms a step opens by name; the control that opens one carries `data-opens-view` with it. */
  views?: Record<string, ComponentType<StepDialogViewProps>>;
  /** Steps this open does not walk; a step that is never rendered is never in the stepper. */
  omit?: readonly Step[];
  /** Runs on the last step's button in the wizard layout, on Save in the step layout. */
  onSave: () => void;
  /** The caller's name, so a test tells `UserEditorDialog` from `GroupEditorDialog`. */
  'data-component'?: string;
};

const STEP_DIALOG_NAME = 'StepDialog';

/**
 * The shell of a dialog made of steps: the one `Root`, its close guard and the view it shows. The steps
 * themselves are `StepDialogMainContent`.
 *
 * ! Every way out but a save — overlay, Escape, the header's cross, Cancel — asks first while the form
 * ! is dirty. The question is the footer's: the body goes inert under it, and Escape is the way back.
 * ! While a view is shown, the same ways out leave the view and not the dialog.
 */
export function StepDialog<Step extends string, Field extends string, Form, Entity>({
  views,
  'data-component': componentName = STEP_DIALOG_NAME,
  ...main
}: StepDialogProps<Step, Field, Form, Entity>) {
  const { store } = main;
  const leftViewRef = useRef<string | undefined>(undefined);

  const { open, view, viewDirty, step, saving } = useStore(store.$state, {
    keys: ['open', 'view', 'viewDirty', 'step', 'saving'],
  });
  const dirty = useStore(store.$dirty);
  const { blocked } = useDialogLayer(open);

  const closeQuestion = useI18n('browse.dialog.closeQuestion');

  const viewing = view !== MAIN_VIEW;
  const ViewContent = views?.[view];

  // One guard for whichever content is shown: a close reaches the one `Root`, whatever is in it.
  const guard = useCloseGuard({
    dirty: viewing ? viewDirty : dirty,
    open,
    onOpenChange: (next) => {
      if (next) {
        return;
      }
      if (viewing) {
        store.closeView();
      } else {
        store.close();
      }
    },
  });

  const held = saving || blocked;

  const question: FooterQuestion | undefined = guard.asking
    ? { text: closeQuestion, onConfirm: guard.discard, onKeep: guard.keep }
    : undefined;

  const cancel = (): void => {
    if (!held) {
      guard.requestClose();
    }
  };

  if (viewing) {
    leftViewRef.current = view;
  } else if (!open) {
    leftViewRef.current = undefined;
  }

  return (
    <ActionDialog.Root
      open={open}
      step={step}
      onStepChange={(next) => store.goToStep(next as Step)}
      onOpenChange={(next, details) => {
        if (!held) {
          guard.onOpenChange(next, details);
        }
      }}
    >
      <ActionDialog.Portal>
        <ActionDialog.Overlay />
        {view === MAIN_VIEW && (
          <StepDialogMainContent
            {...main}
            data-component={componentName}
            question={question}
            onCancel={cancel}
            returnedFrom={leftViewRef.current}
            blocked={blocked}
          />
        )}
        {viewing && ViewContent !== undefined && (
          <ViewContent question={question} onCancel={cancel} />
        )}
      </ActionDialog.Portal>
    </ActionDialog.Root>
  );
}

StepDialog.displayName = STEP_DIALOG_NAME;
