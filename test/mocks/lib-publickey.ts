import { vi } from 'vite-plus/test';

export const generateKid = vi.fn<(publicKey: string) => string>();
