import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ cwd: process.cwd() });

async function violations(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? [])
    .filter((m) => m.ruleId === 'no-restricted-imports')
    .map((m) => m.message);
}

// Each case starts eslint; on a busy machine that takes longer than the default 5 s.
describe('layer import rules (T1)', { timeout: 30_000 }, () => {
  const forbidden: [string, string, string][] = [
    ['src/domain/x.ts', "import Phaser from 'phaser';", 'phaser'],
    ['src/domain/x.ts', "import { A } from '../application/a';", 'application'],
    ['src/domain/x.ts', "import type { A } from '../ports';", 'ports'],
    ['src/application/x.ts', "import Phaser from 'phaser';", 'phaser'],
    ['src/application/x.ts', "import { A } from '../infrastructure/a';", 'infrastructure'],
    ['src/application/x.ts', "import { A } from '../presentation/a';", 'presentation'],
    ['src/ports/x.ts', "import { A } from '../infrastructure/a';", 'infrastructure'],
    ['src/infrastructure/x.ts', "import { A } from '../presentation/a';", 'presentation'],
    ['src/presentation/x.ts', "import { A } from '../infrastructure/a';", 'infrastructure'],
    // Playgama Bridge is the business of infrastructure alone (R2).
    ['src/domain/x.ts', "import bridge from '@playgama/bridge';", '@playgama/bridge'],
    ['src/application/x.ts', "import bridge from '@playgama/bridge';", '@playgama/bridge'],
    ['src/ports/x.ts', "import bridge from '@playgama/bridge';", '@playgama/bridge'],
    ['src/presentation/x.ts', "import bridge from '@playgama/bridge';", '@playgama/bridge'],
    ['src/presentation/x.ts', "import c from '@playgama/bridge/constants';", '@playgama/bridge'],
  ];

  it.each(forbidden)('%s: %s is rejected', async (file, code, layer) => {
    const found = await violations(file, code);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(layer);
  });

  it('allows imports in the permitted direction', async () => {
    expect(await violations('src/application/x.ts', "import type { A } from '../ports';")).toEqual(
      [],
    );
    expect(await violations('src/application/x.ts', "import { A } from '../domain/a';")).toEqual(
      [],
    );
    expect(await violations('src/presentation/x.ts', "import Phaser from 'phaser';")).toEqual([]);
    expect(
      await violations('src/infrastructure/bridge/x.ts', "import bridge from '@playgama/bridge';"),
    ).toEqual([]);
  });
});
