import { describe, expect, it } from 'vite-plus/test';

import { toApplicationsMessage, toPrincipalsMessage } from './topics';

describe('toPrincipalsMessage', () => {
  it('accepts what the hub publishes', () => {
    const message = toPrincipalsMessage({
      operation: 'updated',
      changes: [
        { kind: 'user', key: 'user:system:alice' },
        { kind: 'idProvider', key: 'system' },
      ],
    });

    expect(message).toEqual({
      operation: 'updated',
      changes: [
        { kind: 'user', key: 'user:system:alice' },
        { kind: 'idProvider', key: 'system' },
      ],
    });
  });

  it('refuses anything that is not a message', () => {
    expect(toPrincipalsMessage(undefined)).toBeUndefined();
    expect(toPrincipalsMessage('deleted')).toBeUndefined();
    expect(toPrincipalsMessage({ operation: 'deleted' })).toBeUndefined();
    expect(toPrincipalsMessage({ operation: 'moved', changes: [] })).toBeUndefined();
  });

  it('drops the message whole when one change is unknown', () => {
    const message = toPrincipalsMessage({
      operation: 'created',
      changes: [
        { kind: 'user', key: 'user:system:alice' },
        { kind: 'folder', key: 'users' },
      ],
    });

    expect(message).toBeUndefined();
    expect(
      toPrincipalsMessage({ operation: 'created', changes: [{ kind: 'user', key: '' }] }),
    ).toBeUndefined();
  });
});

describe('toApplicationsMessage', () => {
  it('reads a lifecycle event to its type and key', () => {
    expect(
      toApplicationsMessage({
        eventType: 'STOPPED',
        key: 'com.example.app',
        systemApplication: false,
      }),
    ).toEqual({ eventType: 'STOPPED', key: 'com.example.app' });
  });

  it('drops a type it does not know, and a message without a key', () => {
    expect(
      toApplicationsMessage({ eventType: 'RESOLVED', key: 'com.example.app' }),
    ).toBeUndefined();
    expect(toApplicationsMessage({ eventType: 'STARTED' })).toBeUndefined();
    expect(toApplicationsMessage(null)).toBeUndefined();
  });
});
