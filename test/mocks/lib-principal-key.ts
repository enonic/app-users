import { vi } from 'vite-plus/test';

// Valid unless a test says otherwise: a reset restores this, not `undefined`.
export const isPrincipalKey = vi.fn<(key: string) => boolean>(() => true);
