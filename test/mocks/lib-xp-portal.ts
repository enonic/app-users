import { vi } from 'vite-plus/test';

export const apiUrl = vi.fn<(params: { api: string; type?: string; path?: string }) => string>();
