import { describe, expect, it } from 'vite-plus/test';

import type { User } from '../../../entities/principal';
import { toServiceAccountRow } from './service-accounts.rows';

const account: User = {
  type: 'user',
  key: 'user:system:reporting',
  displayName: 'Reporting service',
  login: 'reporting',
  idProvider: 'system',
  hasPassword: false,
};

describe('toServiceAccountRow', () => {
  it('keys the row by the user key so the route param matches', () => {
    expect(toServiceAccountRow(account).key).toBe('user:system:reporting');
  });

  it('shows the display name over the user name without an email', () => {
    const { title, subtitle } = toServiceAccountRow(account);

    expect(title).toBe('Reporting service');
    expect(subtitle).toBe('reporting');
  });

  it('shows the email when the account has one', () => {
    expect(toServiceAccountRow({ ...account, email: 'reports@example.com' }).subtitle).toBe(
      'reports@example.com',
    );
    expect(toServiceAccountRow({ ...account, email: '' }).subtitle).toBe('reporting');
  });

  it('carries no provider cell — every row is the system store', () => {
    expect(toServiceAccountRow(account).meta).toBeUndefined();
  });

  it('keeps the platform users out of the selection', () => {
    expect(toServiceAccountRow(account).selectable).toBe(true);
    expect(toServiceAccountRow({ ...account, key: 'user:system:su' }).selectable).toBe(false);
    expect(toServiceAccountRow({ ...account, key: 'user:system:anonymous' }).selectable).toBe(
      false,
    );
  });

  it('carries the icon the page hands it', () => {
    expect(toServiceAccountRow(account, 'icon').icon).toBe('icon');
  });
});
