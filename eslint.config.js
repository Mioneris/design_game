import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

const layerMessage = (from, to) => `Layer rule (T1): ${from} must not import ${to}.`;

const BRIDGE = '@playgama/bridge';

/**
 * Builds a no-restricted-imports rule from what a layer must not depend on: layer names, `phaser`,
 * and Playgama Bridge (infrastructure alone may import it, R2).
 */
const forbid = (from, targets) => ({
  'no-restricted-imports': [
    'error',
    {
      paths: targets.includes('phaser')
        ? [{ name: 'phaser', message: layerMessage(from, 'phaser') }]
        : [],
      patterns: targets
        .filter((t) => t !== 'phaser')
        .map((t) =>
          t === BRIDGE
            ? { group: ['@playgama/*'], message: layerMessage(from, BRIDGE) }
            : { group: [`**/${t}`, `**/${t}/**`], message: layerMessage(from, t) },
        ),
    },
  ],
});

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'art/**', 'prototypes/**', '.claude/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  // Direction: domain <- application <- infrastructure <- presentation. Ports sit beside domain.
  {
    files: ['src/domain/**/*.ts'],
    rules: forbid('domain', [
      'phaser',
      '@playgama/bridge',
      'application',
      'ports',
      'infrastructure',
      'presentation',
    ]),
  },
  {
    files: ['src/application/**/*.ts'],
    rules: forbid('application', ['phaser', '@playgama/bridge', 'infrastructure', 'presentation']),
  },
  {
    files: ['src/ports/**/*.ts'],
    rules: forbid('ports', ['phaser', '@playgama/bridge', 'infrastructure', 'presentation']),
  },
  {
    files: ['src/infrastructure/**/*.ts'],
    rules: forbid('infrastructure', ['presentation']),
  },
  {
    files: ['src/presentation/**/*.ts'],
    rules: forbid('presentation', ['@playgama/bridge', 'infrastructure']),
  },
  prettier,
);
