// Rules for the release ZIP (R6, docs/PLAYABLES.md 1.9, 1.10, «YouTube Playables», S1): what the
// automatic check of the Playgama console looks at, checked at home. Pure: takes the entry names.

/** Not more files than this in the archive (YouTube Playables). */
export const MAX_FILES = 8000;
/** Every part of a path: letters, digits, `.`, `-`, `_` (YouTube Playables; 1.10 asks for Latin). */
export const NAME_PART = /^[A-Za-z0-9._-]+$/;
/** Files an OS or a tool leaves behind; dot-files are refused as a whole. */
const SYSTEM_NAMES = new Set(['thumbs.db', 'desktop.ini', 'ehthumbs.db', '__macosx']);
/** Must lie at the root of the archive: the page and the Bridge config beside it (1.10, S1). */
export const REQUIRED_AT_ROOT = ['index.html', 'playgama-bridge.js', 'playgama-bridge-config.json'];

/**
 * The problems of an archive with these entry names (paths with `/`, files only), as sentences.
 * `config` is the text of `playgama-bridge-config.json` when it is there: it must be valid JSON.
 */
export function zipProblems(names, config) {
  const problems = [];
  if (names.length > MAX_FILES) problems.push(`${names.length} files, more than ${MAX_FILES}`);
  for (const required of REQUIRED_AT_ROOT) {
    if (!names.includes(required)) problems.push(`${required} is not at the root of the archive`);
  }
  for (const name of names) {
    const parts = name.split('/');
    const bad = parts.find((part) => !NAME_PART.test(part));
    if (bad !== undefined) problems.push(`${name}: "${bad}" has characters outside [A-Za-z0-9._-]`);
    const system = parts.find(
      (part) => part.startsWith('.') || SYSTEM_NAMES.has(part.toLowerCase()),
    );
    if (system !== undefined) problems.push(`${name}: system or hidden file "${system}"`);
  }
  if (config !== undefined) {
    try {
      const parsed = JSON.parse(config);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
        problems.push('playgama-bridge-config.json is not a JSON object');
    } catch (error) {
      problems.push(`playgama-bridge-config.json is not valid JSON: ${error.message}`);
    }
  }
  return problems;
}
