import { ActionDialog } from '@enonic/ui-kit';
import { useStore } from '@nanostores/preact';
import type { ComponentType } from 'preact';
import { useRef } from 'preact/hooks';

import type { StepDialogProps, StepDialogViewProps } from './StepDialog';
import { StepDialogFooter } from './StepDialogFooter';
import { StepDialogHeader } from './StepDialogHeader';

export type StepDialogMainContentProps<
  Step extends string,
  Field extends string,
  Form,
  Entity,
> = Omit<StepDialogProps<Step, Field, Form, Entity>, 'views'> &
  StepDialogViewProps & {
    /** The view just left, whose opener takes the focus back. */
    returnedFrom: string | undefined;
    /** Whether another dialog is open over this one. */
    blocked: boolean;
  };

const STEP_DIALOG_MAIN_CONTENT_NAME = 'StepDialogMainContent';

/** The main view: the store's `title` over the step's, the steps the layout shows, the footer. */
export function StepDialogMainContent<Step extends string, Field extends string, Form, Entity>({
  store,
  glyph,
  panels,
  omit,
  onSave,
  question,
  onCancel,
  returnedFrom,
  blocked,
  'data-component': componentName = STEP_DIALOG_MAIN_CONTENT_NAME,
}: StepDialogMainContentProps<Step, Field, Form, Entity>) {
  const contentRef = useRef<HTMLDivElement>(null);

  const { layout, step } = useStore(store.$state, { keys: ['layout', 'step'] });
  const locks = useStore(store.$stepLocks);

  const shown =
    layout === 'wizard'
      ? store.steps.order.filter((value) => omit?.includes(value) !== true)
      : [step];

  return (
    <ActionDialog.Content
      ref={contentRef}
      data-component={componentName}
      className="gap-10 p-5 md:max-w-184 md:min-w-180 md:p-10"
      onEscapeKeyDown={(event) => {
        if (blocked) {
          event.preventDefault();
        }
      }}
      // The steps were unmounted under the view, so the control that opened it is a new element.
      onOpenAutoFocus={(event) => {
        if (returnedFrom === undefined) {
          return;
        }
        const opener = contentRef.current?.querySelector<HTMLElement>(
          `[data-opens-view="${returnedFrom}"]`,
        );
        if (opener != null) {
          event.preventDefault();
          opener.focus();
        }
      }}
    >
      <StepDialogHeader store={store} glyph={glyph} />

      <ActionDialog.Body className="-m-1.5 p-1.5">
        {shown.map((value) => {
          const Panel: ComponentType = panels[value];
          return (
            <ActionDialog.StepContent key={value} step={value} locked={locks[value]}>
              <Panel />
            </ActionDialog.StepContent>
          );
        })}
      </ActionDialog.Body>

      <StepDialogFooter store={store} question={question} onSave={onSave} onCancel={onCancel} />
    </ActionDialog.Content>
  );
}

StepDialogMainContent.displayName = STEP_DIALOG_MAIN_CONTENT_NAME;
