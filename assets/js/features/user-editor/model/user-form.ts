import { idProviderOf, SYSTEM_ID_PROVIDER } from '@enonic/ui-utils';

import {
  derivePrincipalName,
  isIllegalPrincipalName,
  isReservedPrincipalName,
  type PrincipalRef,
  type User,
} from '../../../entities/principal';
import { isEmailAddress, sameKeys, type FieldErrors } from '../../../shared/form';
import type { StepDialogMode, StepDialogPayload } from '../../../shared/step-dialog';
import { isPasswordAccepted, passwordStrength } from './password-strength';

export type UserEditorPayload = StepDialogPayload<User>;

/**
 * A key the wizard is holding until the save. It has no `kid` — the server computes that from the
 * material — and `privateKey` only when the pair was generated here rather than uploaded.
 *
 * ! `privateKey` is secret. It reaches the user as a download once the save lands, and nowhere else:
 * ! not the summary, not a log.
 */
export type PendingPublicKey = {
  id: string;
  label?: string;
  publicKey: string;
  privateKey?: string;
};

export type UserForm = {
  idProvider: string;
  name: string;
  displayName: string;
  email: string;
  password?: string;
  clearPassword?: boolean;
  /** Barred from logging in, whatever the credential. */
  disabled: boolean;
  roles: readonly PrincipalRef[];
  groups: readonly PrincipalRef[];
  keyAdditions: readonly PendingPublicKey[];
  /** The `kid`s of stored keys the save will revoke. */
  keyRemovals: readonly string[];
  /** Whether the user has taken the name over; until then a create derives it from the display name. */
  nameEdited?: boolean;
};

export type UserFormField = 'idProvider' | 'name' | 'displayName' | 'email' | 'password';

export type UserFormErrors = FieldErrors<UserFormField>;

export const USER_FORM_FIELDS: readonly UserFormField[] = [
  'idProvider',
  'name',
  'displayName',
  'email',
  'password',
];

export function initialUserForm(
  payload: UserEditorPayload,
  defaultProvider = '',
  memberships: { roles?: readonly PrincipalRef[]; groups?: readonly PrincipalRef[] } = {},
): UserForm {
  if (payload.mode === 'create') {
    return {
      idProvider: defaultProvider,
      name: '',
      displayName: '',
      email: '',
      disabled: false,
      roles: [],
      groups: [],
      keyAdditions: [],
      keyRemovals: [],
    };
  }

  const { entity: user } = payload;

  return {
    idProvider: idProviderOf(user.key) ?? '',
    name: user.login,
    displayName: user.displayName,
    email: user.email ?? '',
    disabled: user.disabled === true,
    roles: memberships.roles ?? [],
    groups: memberships.groups ?? [],
    keyAdditions: [],
    keyRemovals: [],
  };
}

export function nextUserForm(
  previous: UserForm,
  next: UserForm,
  { mode }: { mode: StepDialogMode },
): UserForm {
  if (next.name !== previous.name) {
    return { ...next, nameEdited: true };
  }

  if (next.nameEdited === true || mode === 'edit') {
    return next;
  }

  return { ...next, name: derivePrincipalName(next.displayName) };
}

export function sameUserForm(saved: UserForm, edited: UserForm): boolean {
  return (
    edited.password === undefined &&
    edited.clearPassword !== true &&
    edited.keyAdditions.length === 0 &&
    edited.keyRemovals.length === 0 &&
    saved.idProvider === edited.idProvider &&
    saved.name.trim() === edited.name.trim() &&
    saved.displayName.trim() === edited.displayName.trim() &&
    saved.email.trim() === edited.email.trim() &&
    saved.disabled === edited.disabled &&
    sameKeys(saved.roles, edited.roles) &&
    sameKeys(saved.groups, edited.groups)
  );
}

export type UserFormContext = {
  /**
   * A user whose fields a remote system owns: the dialog shows no step for them, so an error on one
   * could never be seen or fixed — and a membership edit must still save.
   */
  remoteUser?: boolean;
  /** The email the server holds. XP stores forms `isEmailAddress` refuses, so an untouched one passes. */
  storedEmail?: string;
};

export function validateUserForm(
  form: UserForm,
  mode: StepDialogMode,
  { remoteUser = false, storedEmail }: UserFormContext = {},
): UserFormErrors {
  const errors: UserFormErrors = {};

  if (!remoteUser && form.displayName.trim().length === 0) {
    errors.displayName = 'users.dialog.displayNameRequired';
  }

  if (mode === 'create') {
    const name = form.name.trim();
    if (name.length === 0) {
      errors.name = 'users.dialog.idRequired';
    } else if (isReservedPrincipalName(name)) {
      errors.name = 'users.dialog.idReserved';
    } else if (isIllegalPrincipalName(name)) {
      errors.name = 'users.dialog.idInvalid';
    }
  }

  if (!remoteUser) {
    const email = form.email.trim();
    if (email.length === 0) {
      errors.email = 'users.dialog.emailRequired';
    } else if (email !== storedEmail?.trim() && !isEmailAddress(email)) {
      errors.email = 'users.dialog.emailInvalid';
    }
  }

  if (mode === 'create' && form.idProvider.length === 0) {
    errors.idProvider = 'users.dialog.idProviderRequired';
  }

  if (form.password !== undefined) {
    if (form.password.length === 0) {
      errors.password = 'users.dialog.passwordRequired';
    } else if (/\s/.test(form.password)) {
      errors.password = 'users.dialog.passwordSpaces';
    } else if (!isPasswordAccepted(passwordStrength(form.password))) {
      errors.password = 'users.dialog.passwordTooWeak';
    }
  }

  return errors;
}

export function showsPublicKeys(form: UserForm): boolean {
  return form.idProvider === SYSTEM_ID_PROVIDER;
}

export type PasswordAction = 'set' | 'change';

export function passwordActions(hasPassword: boolean): {
  action: PasswordAction;
  clearable: boolean;
} {
  return { action: hasPassword ? 'change' : 'set', clearable: hasPassword };
}
