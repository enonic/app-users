import { Button, Input } from '@enonic/ui';
import { ActionDialog } from '@enonic/ui-kit';
import { Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'preact/hooks';

import { useI18n } from '../../../shared/i18n';
import type { StepDialogViewProps } from '../../../shared/step-dialog/StepDialog';
import { FieldLabel } from '../../../shared/ui/FieldLabel';
import { generateKeyPair, readPublicKeyPem } from '../model/key-pair';
import { closeAddPublicKey, stagePublicKey } from '../model/user-editor.store';

export type AddPublicKeyFormProps = StepDialogViewProps & {
  'data-component'?: string;
};

const LABEL_ID = 'public-key-label';
const ADD_PUBLIC_KEY_FORM_NAME = 'AddPublicKeyForm';

/**
 * The view of the user editor that adds a public key. The key is staged in the wizard, which writes it
 * when the user is saved.
 */
export function AddPublicKeyForm({
  question,
  onCancel,
  'data-component': componentName = ADD_PUBLIC_KEY_FORM_NAME,
}: AddPublicKeyFormProps) {
  const labelRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const leftRef = useRef(false);

  const title = useI18n('users.dialog.addKeyTitle');
  const labelLabel = useI18n('users.dialog.keyLabel');
  const helpText = useI18n('users.dialog.addKeyHelp');
  const generateLabel = useI18n('users.dialog.generateKey');
  const uploadLabel = useI18n('users.dialog.uploadKey');
  const notPublicLabel = useI18n('users.dialog.keyNotPublic');
  const generateFailedLabel = useI18n('users.dialog.keyGenerateFailed');
  const uploadFailedLabel = useI18n('users.dialog.keyReadFailed');
  const cancelLabel = useI18n('browse.dialog.cancel');

  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();

  // ! A key that arrives after the view was left is dropped: leaving is how the user says no.
  useEffect(
    () => () => {
      leftRef.current = true;
    },
    [],
  );

  const named = label.trim().length > 0 ? label.trim() : undefined;
  const unnamed = named === undefined;

  const fail = (error: string): void => {
    setBusy(false);
    setFailure(error);
  };

  const handleGenerate = async (): Promise<void> => {
    setBusy(true);
    setFailure(undefined);

    try {
      const pair = await generateKeyPair();
      if (leftRef.current) {
        return;
      }
      stagePublicKey({ label: named, publicKey: pair.publicKey, privateKey: pair.privateKey });
      closeAddPublicKey();
    } catch (thrown) {
      fail(messageOf(thrown, generateFailedLabel));
    }
  };

  const handleUpload = async (file: File): Promise<void> => {
    setBusy(true);
    setFailure(undefined);

    try {
      const publicKey = readPublicKeyPem(await file.text());
      if (leftRef.current) {
        return;
      }

      if (publicKey === undefined) {
        fail(notPublicLabel);
        return;
      }

      stagePublicKey({ label: named, publicKey });
      closeAddPublicKey();
    } catch (thrown) {
      fail(messageOf(thrown, uploadFailedLabel));
    }
  };

  return (
    <ActionDialog.Content
      data-component={componentName}
      // ? By hand: the dialog seeks its autofocus target in the current step's panel, and a view has none.
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        labelRef.current?.focus();
      }}
    >
      <ActionDialog.DefaultHeader title={title} withClose />

      <ActionDialog.Body>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <FieldLabel text={labelLabel} required htmlFor={LABEL_ID} />
            <Input
              ref={labelRef}
              id={LABEL_ID}
              value={label}
              onInput={({ currentTarget }) => setLabel(currentTarget.value)}
            />
          </div>

          <p className="text-subtle text-sm">{helpText}</p>

          <input
            ref={fileRef}
            type="file"
            accept=".pem,application/x-pem-file"
            className="hidden"
            onChange={({ currentTarget }) => {
              const [file] = currentTarget.files ?? [];
              currentTarget.value = '';
              if (file !== undefined) {
                void handleUpload(file);
              }
            }}
          />

          <Button
            className="self-start"
            variant="outline"
            size="sm"
            endIcon={Upload}
            label={uploadLabel}
            disabled={busy || unnamed}
            onClick={() => fileRef.current?.click()}
          />
        </div>
      </ActionDialog.Body>

      <ActionDialog.Footer error={failure} question={question}>
        <Button variant="text" size="lg" label={cancelLabel} onClick={onCancel} />
        <ActionDialog.Action
          label={generateLabel}
          disabled={busy || unnamed}
          closeOnClick={false}
          onClick={() => void handleGenerate()}
        />
      </ActionDialog.Footer>
    </ActionDialog.Content>
  );
}

AddPublicKeyForm.displayName = ADD_PUBLIC_KEY_FORM_NAME;

//
// * Internal
//

function messageOf(thrown: unknown, fallback: string): string {
  return thrown instanceof Error && thrown.message.length > 0 ? thrown.message : fallback;
}
