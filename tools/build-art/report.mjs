// Plain-text weight table for the atlases (3.5).
export function formatReport({ atlases, warnings, stats }) {
  const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
  const lines = ['atlas                   lazy  frames  pages  size'];
  for (const a of atlases) {
    lines.push(
      `${a.key.padEnd(23)} ${String(a.lazy).padEnd(5)} ${String(a.frames).padStart(6)}  ${String(a.pages.length).padStart(5)}  ${kb(a.bytes)}`,
    );
  }
  const game = atlases.filter((a) => a.kind === 'game');
  lines.push(
    `game total: ${kb(game.reduce((sum, a) => sum + a.bytes, 0))} (startup ${kb(game.filter((a) => !a.lazy).reduce((sum, a) => sum + a.bytes, 0))})`,
  );
  lines.push(`cache: ${stats.cacheHits} hit / ${stats.cacheMisses} miss, ${stats.ms} ms`);
  for (const warning of warnings) lines.push(`warning: ${warning}`);
  return lines.join('\n');
}
