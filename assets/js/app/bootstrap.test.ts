import { errAsync, okAsync } from 'neverthrow';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import type { Host } from '../shared/sections';

const { requestGraphQlRoots, setGraphQlEndpoint } = vi.hoisted(() => ({
  requestGraphQlRoots: vi.fn(),
  setGraphQlEndpoint: vi.fn(),
}));

vi.mock('../shared/api', () => ({ requestGraphQlRoots, setGraphQlEndpoint }));

const CONFIG = {
  appId: 'com.enonic.xp.app.users',
  appVersion: '8.1.0',
  administrator: false,
  eventsUrl: '/_/admin:events',
  readOnlyMode: false,
  userKey: 'user:system:su',
};
const PHRASES = { 'browse.toolbar': 'Users' };

const BASE_URL =
  '/admin/com.enonic.xp.app.settings/main/_/admin:extension/com.enonic.xp.app.users:users';

/** Only the two members the bootstrap reads; the rest of the contract is nothing to do with it. */
const host = (locale = 'en') => ({ baseUrl: BASE_URL, locale }) as unknown as Host;

function answers(data: unknown, message?: string) {
  requestGraphQlRoots.mockReturnValue(okAsync({ data, message }));
}

/**
 * The memo lives for the life of the module, which is the behaviour under test — so each case gets a
 * fresh module graph, and the stores it filled are read from that same graph.
 */
async function run(locale = 'en') {
  vi.resetModules();

  const [{ bootstrap }, { $bootstrap }, { $config }, { $phrases }, { $adminHolders }] =
    await Promise.all([
      import('./bootstrap'),
      import('./bootstrap.store'),
      import('../shared/config'),
      import('../shared/i18n'),
      import('../entities/principal'),
    ]);

  await bootstrap(host(locale));

  return { bootstrap, $bootstrap, $config, $phrases, $adminHolders };
}

beforeEach(() => {
  requestGraphQlRoots.mockReset();
  setGraphQlEndpoint.mockReset();
  answers({ config: CONFIG, phrases: PHRASES });
});

describe('bootstrap', () => {
  it('keeps the holders of the administrator role the same document read', async () => {
    answers({
      config: CONFIG,
      phrases: PHRASES,
      adminHolders: ['role:system.admin', 'user:system:su'],
    });

    const { $adminHolders } = await run();

    expect([...$adminHolders.get()]).toEqual(['role:system.admin', 'user:system:su']);
  });

  it('still starts when the holders could not be read, locking nothing', async () => {
    answers({ config: CONFIG, phrases: PHRASES, adminHolders: null }, 'Denied');

    const { $bootstrap, $adminHolders } = await run();

    expect($bootstrap.get()).toEqual({ status: 'ready' });
    expect($adminHolders.get().size).toBe(0);
  });

  it('fills both stores from one document', async () => {
    const { $bootstrap, $config, $phrases } = await run();

    expect($config.get()).toEqual(CONFIG);
    expect($phrases.get()).toEqual(PHRASES);
    expect($bootstrap.get()).toEqual({ status: 'ready' });
  });

  it('asks for the locale the shell resolved, as a variable', async () => {
    await run('no');

    const [roots, name, options] = requestGraphQlRoots.mock.calls[0] as [
      { field: string }[],
      string,
      { values: Record<string, unknown> },
    ];

    expect(roots.map((root) => root.field)).toEqual(['config', 'phrases', 'adminHolders']);
    expect(name).toBe('Bootstrap');
    expect(options.values).toEqual({ locale: 'no' });
  });

  it('runs once however often it is called, since the module outlives a mount', async () => {
    const { bootstrap } = await run();

    await bootstrap(host());
    await bootstrap(host());

    expect(requestGraphQlRoots).toHaveBeenCalledTimes(1);
  });

  it('fails when a root the section cannot start without came back null', async () => {
    answers({ config: null, phrases: PHRASES }, 'Field `config` blew up');

    const { $bootstrap, $config } = await run();

    expect($bootstrap.get()).toEqual({ status: 'error', error: 'Field `config` blew up' });
    expect($config.get()).toBeUndefined();
  });

  it('fails when the phrases payload is not a map of strings', async () => {
    answers({ config: CONFIG, phrases: { 'browse.toolbar': 42 } });

    const { $bootstrap, $phrases } = await run();

    expect($bootstrap.get().status).toBe('error');
    expect($phrases.get()).toEqual({});
  });

  it("points the transport at the section's own endpoint", async () => {
    await run();

    expect(setGraphQlEndpoint).toHaveBeenCalledWith(`${BASE_URL}/graphql`);
  });

  it('reports a request that rejected rather than leaving the section on its skeleton', async () => {
    requestGraphQlRoots.mockReturnValue({
      match: () => Promise.reject(new Error('Boom')),
    });

    const { $bootstrap } = await run();

    expect($bootstrap.get()).toEqual({ status: 'error', error: 'Boom' });
  });

  it('reports a request that failed outright', async () => {
    requestGraphQlRoots.mockReturnValue(errAsync(new Error('Network error')));

    const { $bootstrap } = await run();

    expect($bootstrap.get()).toEqual({ status: 'error', error: 'Network error' });
  });
});
