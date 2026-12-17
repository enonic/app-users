import { getUser, hasRole } from '/lib/xp/auth';
import { apiUrl } from '/lib/xp/portal';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { configQueryFields } from './config.fields';

beforeEach(() => {
  vi.stubGlobal('app', { name: 'com.enonic.xp.app.users', version: '8.1.0' });
  vi.mocked(apiUrl).mockImplementation(({ api }) => `/_/${api}`);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('config', () => {
  it("answers this application's own key and version, not the shell's", () => {
    expect(configQueryFields.config.resolve?.({} as never)).toMatchObject({
      appId: 'com.enonic.xp.app.users',
      appVersion: '8.1.0',
    });
  });

  it('hands the section the events hub url of the request it came in on', () => {
    expect(configQueryFields.config.resolve?.({} as never)).toMatchObject({
      eventsUrl: '/_/admin:events',
    });
    expect(vi.mocked(apiUrl)).toHaveBeenCalledWith({ api: 'admin:events' });
  });

  it('names the caller, so that the section knows which user is its own', () => {
    vi.mocked(getUser).mockReturnValue({
      type: 'user',
      key: 'user:system:alice',
      displayName: 'Alice',
      login: 'alice',
      idProvider: 'system',
      hasPassword: true,
    });

    expect(configQueryFields.config.resolve?.({} as never)).toMatchObject({
      userKey: 'user:system:alice',
    });
  });

  it.each([
    { holder: 'the user app role alone', roles: ['role:system.user.app'], readOnlyMode: true },
    {
      holder: 'the user app and user admin roles',
      roles: ['role:system.user.app', 'role:system.user.admin'],
      readOnlyMode: false,
    },
    { holder: 'the system admin role', roles: ['role:system.admin'], readOnlyMode: false },
    {
      holder: 'the system admin and user app roles',
      roles: ['role:system.admin', 'role:system.user.app'],
      readOnlyMode: false,
    },
  ])('answers readOnlyMode $readOnlyMode for $holder', ({ roles, readOnlyMode }) => {
    vi.mocked(hasRole).mockImplementation((role) => roles.includes(role));

    expect(configQueryFields.config.resolve?.({} as never)).toMatchObject({ readOnlyMode });
  });
});

describe('config.administrator', () => {
  it.each([
    { roles: ['role:system.admin'], administrator: true },
    { roles: ['role:system.user.admin', 'role:system.user.app'], administrator: false },
  ])('answers $administrator for a caller holding $roles', ({ roles, administrator }) => {
    vi.mocked(hasRole).mockImplementation((role) => roles.includes(role));

    expect(configQueryFields.config.resolve?.({} as never)).toMatchObject({ administrator });
  });
});
