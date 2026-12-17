import { describe, expect, it } from 'vite-plus/test';

import type { User } from '../../../entities/principal';
import { toUserRow } from './users.rows';

const user: User = {
  type: 'user',
  key: 'user:ldap:alice',
  displayName: 'Alice Ward',
  login: 'alice',
  email: 'alice.ward@example.com',
  idProvider: 'ldap',
  hasPassword: false,
};

describe('toUserRow', () => {
  it('keys the row by the user key so the route param matches', () => {
    expect(toUserRow(user).key).toBe('user:ldap:alice');
  });

  it('shows the display name over the email', () => {
    const { title, subtitle } = toUserRow(user);

    expect(title).toBe('Alice Ward');
    expect(subtitle).toBe('alice.ward@example.com');
  });

  it('falls back to the user name without an email', () => {
    expect(toUserRow({ ...user, email: undefined }).subtitle).toBe('alice');
    expect(toUserRow({ ...user, email: '' }).subtitle).toBe('alice');
  });

  it('names the provider in the provenance cell', () => {
    expect(toUserRow(user).meta).toEqual(['ldap']);
  });

  it('carries the icon the page hands it', () => {
    expect(toUserRow(user, 'icon').icon).toBe('icon');
  });
});
