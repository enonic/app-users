import { AppError } from '@enonic/ui-utils';
import { errAsync, okAsync, ResultAsync } from 'neverthrow';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { createSelectionStore, type SelectionStore } from '../../../shared/selection';
import { fetchPrincipalsByKeys } from '../api/principal-search.api';
import { untickGone } from './principal-ticks';
import type { PrincipalKey, PrincipalRef } from './principal.types';

vi.mock('../api/principal-search.api', () => ({ fetchPrincipalsByKeys: vi.fn() }));

const ALICE = 'user:system:alice';
const BOB = 'user:system:bob';

function ref(key: string): PrincipalRef {
  return { type: 'user', key: key as PrincipalKey, displayName: key };
}

let selection: SelectionStore;

function ticked(): string[] {
  return [...selection.$selected.get()];
}

beforeEach(() => {
  selection = createSelectionStore();
  vi.mocked(fetchPrincipalsByKeys).mockReset();
});

describe('untickGone', () => {
  it('asks for every ticked key in one request', async () => {
    selection.replace([ALICE, BOB]);
    vi.mocked(fetchPrincipalsByKeys).mockReturnValue(okAsync([ref(ALICE), ref(BOB)]));

    await untickGone(selection, []);

    expect(fetchPrincipalsByKeys).toHaveBeenCalledTimes(1);
    expect(fetchPrincipalsByKeys).toHaveBeenCalledWith([ALICE, BOB], undefined);
    expect(ticked()).toEqual([ALICE, BOB]);
  });

  it('unticks the keys nothing answers to', async () => {
    selection.replace([ALICE, BOB]);
    vi.mocked(fetchPrincipalsByKeys).mockReturnValue(okAsync([ref(BOB)]));

    await untickGone(selection, []);

    expect(ticked()).toEqual([BOB]);
  });

  it('leaves out the ticks the page lists', async () => {
    selection.replace([ALICE, BOB]);
    vi.mocked(fetchPrincipalsByKeys).mockReturnValue(okAsync([]));

    await untickGone(selection, [ALICE]);

    expect(fetchPrincipalsByKeys).toHaveBeenCalledWith([BOB], undefined);
    expect(ticked()).toEqual([ALICE]);
  });

  it('asks nothing when the page lists every tick', async () => {
    selection.replace([ALICE, BOB]);

    await untickGone(selection, [BOB, ALICE]);

    expect(fetchPrincipalsByKeys).not.toHaveBeenCalled();
    expect(ticked()).toEqual([ALICE, BOB]);
  });

  it('asks nothing when nothing is ticked', async () => {
    await untickGone(selection, []);

    expect(fetchPrincipalsByKeys).not.toHaveBeenCalled();
  });

  it('keeps every tick when the read fails', async () => {
    selection.replace([ALICE, BOB]);
    vi.mocked(fetchPrincipalsByKeys).mockReturnValue(errAsync(new AppError('offline')));

    await untickGone(selection, []);

    expect(ticked()).toEqual([ALICE, BOB]);
  });

  it('keeps every tick when the read was cancelled before it answered', async () => {
    selection.replace([ALICE, BOB]);
    const controller = new AbortController();
    vi.mocked(fetchPrincipalsByKeys).mockReturnValue(okAsync([]));

    const check = untickGone(selection, [], controller.signal);
    controller.abort();
    await check;

    expect(fetchPrincipalsByKeys).toHaveBeenCalledWith([ALICE, BOB], controller.signal);
    expect(ticked()).toEqual([ALICE, BOB]);
  });

  it('leaves a tick made while the read was out', async () => {
    selection.replace([ALICE]);
    let answer: (refs: PrincipalRef[]) => void = () => undefined;
    vi.mocked(fetchPrincipalsByKeys).mockReturnValue(
      ResultAsync.fromSafePromise(new Promise<PrincipalRef[]>((resolve) => (answer = resolve))),
    );

    const check = untickGone(selection, []);
    selection.toggle(BOB, true);
    answer([]);
    await check;

    expect(ticked()).toEqual([BOB]);
  });
});
