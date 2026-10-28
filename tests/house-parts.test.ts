import { describe, expect, it } from 'vitest';
import { housePartIds } from '../tools/validate-content.mjs';
import { housePartsOf } from '../src/presentation/house-parts';

const shape = (over = {}) => ({
  body: 'classic',
  roof: 'gable',
  windows: 'rect',
  door: 'panel',
  porch: 'canopy',
  fence: 'picket',
  chimney: 'brick',
  ...over,
});

describe('housePartsOf: the ids of the parts (STYLE §14.2)', () => {
  it('house_01 keeps the ids of Ф7: first forms and the classic body have no suffix', () => {
    const parts = housePartsOf(shape());
    expect([parts.facade, parts.roof, parts.door, parts.porch, parts.fence]).toEqual([
      'house-facade',
      'house-roof',
      'house-door',
      'house-porch',
      'house-fence',
    ]);
    expect(parts.window('closed')).toBe('window-closed');
    expect(parts.window('done', 'loft')).toBe('window-done-loft');
    expect(parts.chimney('f')).toBe('house-chimney-f');
  });

  it('the other forms are `<part>-<form>`, a roof also `-<body>`, a window `-<form>`', () => {
    const parts = housePartsOf(
      shape({
        body: 'wing',
        roof: 'front',
        windows: 'pediment',
        door: 'glazed',
        porch: 'hood',
        fence: 'stone',
        chimney: 'stone',
      }),
    );
    expect(parts.facade).toBe('house-facade-wing');
    expect(parts.roof).toBe('house-roof-front-wing');
    expect(parts.door).toBe('house-door-glazed');
    expect(parts.porch).toBe('house-porch-hood');
    expect(parts.fence).toBe('house-fence-stone');
    expect(parts.chimney('r')).toBe('house-chimney-stone-r');
    expect(parts.window('shut')).toBe('window-shut-pediment');
    expect(parts.window('done', 'premium')).toBe('window-done-premium-pediment');
  });
});

describe('the Node (validator) and the TypeScript naming agree on every shape', () => {
  it('for every combination of the forms of the table of STYLE §14.3', () => {
    const forms = {
      body: ['classic', 'tall', 'wing'],
      roof: ['gable', 'hip', 'front'],
      windows: ['rect', 'arch', 'pediment'],
      door: ['panel', 'arch', 'glazed'],
      porch: ['canopy', 'hood', 'deck'],
      fence: ['picket', 'hedge', 'stone'],
      chimney: ['brick', 'pipe', 'stone'],
    };
    for (const body of forms.body) {
      for (const roof of forms.roof) {
        for (const windows of forms.windows) {
          for (const chimney of forms.chimney) {
            const s = shape({ body, roof, windows, chimney, door: 'glazed', porch: 'deck' });
            const ts = housePartsOf(s);
            const node = housePartIds(s);
            expect([node.facade, node.roof, node.door, node.porch, node.fence]).toEqual([
              ts.facade,
              ts.roof,
              ts.door,
              ts.porch,
              ts.fence,
            ]);
            expect([node.chimney('f'), node.chimney('r')]).toEqual([
              ts.chimney('f'),
              ts.chimney('r'),
            ]);
            expect(node.window('done', 'loft')).toBe(ts.window('done', 'loft'));
            expect(node.window('shut')).toBe(ts.window('shut'));
          }
        }
      }
    }
  });
});
