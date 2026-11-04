import type { Plugin } from 'vite';

export function artPlugin(): Plugin;

export function startupHints(
  files: readonly { path: string; data: Buffer | Uint8Array }[],
): { tag: string; attrs: Record<string, string>; injectTo: string }[];
