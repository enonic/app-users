import { vi } from 'vite-plus/test';

export const encodeApplicationIcon = vi.fn<(params: { application: string }) => string | null>();
