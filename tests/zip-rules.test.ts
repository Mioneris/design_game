import { describe, expect, it } from 'vitest';
import { MAX_FILES, zipProblems } from '../tools/zip-rules.mjs';

const BASE = ['index.html', 'playgama-bridge.js', 'playgama-bridge-config.json'];
const CONFIG = '{"device":{"supportedOrientations":["portrait"]}}';

describe('zip rules (R6)', () => {
  it('a release archive passes', () => {
    expect(zipProblems([...BASE, 'assets/main-Ab_1.js', 'art/living-2x.webp'], CONFIG)).toEqual([]);
  });

  it('index.html and the Bridge files must lie at the root', () => {
    const problems = zipProblems(['game/index.html', 'playgama-bridge.js'], CONFIG);
    expect(problems).toContain('index.html is not at the root of the archive');
    expect(problems).toContain('playgama-bridge-config.json is not at the root of the archive');
  });

  it('names outside [A-Za-z0-9._-] are refused, in folders too', () => {
    const problems = zipProblems([...BASE, 'art/гостиная.webp', 'my art/a.png', 'a+b.js'], CONFIG);
    expect(problems).toHaveLength(3);
  });

  it('system and hidden files are refused', () => {
    const names = [...BASE, '.DS_Store', '__MACOSX/a.png', 'art/Thumbs.db', 'x/.gitkeep'];
    expect(zipProblems(names, CONFIG).filter((p) => p.includes('system'))).toHaveLength(4);
  });

  it(`more than ${MAX_FILES} files are refused`, () => {
    const many = Array.from({ length: MAX_FILES - 2 }, (_, i) => `a/${i}.png`);
    expect(zipProblems([...BASE, ...many], CONFIG)[0]).toMatch(/more than 8000/);
  });

  it('the Bridge config must be a JSON object', () => {
    expect(zipProblems(BASE, '{oops')[0]).toMatch(/not valid JSON/);
    expect(zipProblems(BASE, '[]')[0]).toMatch(/not a JSON object/);
  });
});
