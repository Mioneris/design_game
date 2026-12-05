import { describe, expect, it } from 'vitest';
import layout from '../src/content/layout.json';
import { layoutMode, type ModeConfig } from '../src/presentation/layout-mode';

const config: ModeConfig = { landscapeAt: 1.2, hysteresis: 0.05 };

describe('layoutMode (Р8a)', () => {
  it('takes its threshold and hysteresis from layout.json', () => {
    expect(layout.mode).toEqual(config);
  });

  it.each([
    [360, 640, 'portrait'],
    [412, 915, 'portrait'],
    [768, 1024, 'portrait'],
    [1000, 1000, 'portrait'],
    [1024, 768, 'landscape'],
    [1280, 720, 'landscape'],
    [1920, 1080, 'landscape'],
    [2560, 1080, 'landscape'],
  ] as const)('%i×%i is %s on the first look', (w, h, mode) => {
    expect(layoutMode(w, h, null, config)).toBe(mode);
  });

  it('on the first look the threshold itself is landscape, just under it portrait', () => {
    expect(layoutMode(1200, 1000, null, config)).toBe('landscape');
    expect(layoutMode(1199, 1000, null, config)).toBe('portrait');
  });

  it('inside the band the previous mode stays', () => {
    for (const w of [1150, 1180, 1200, 1220, 1249]) {
      expect(layoutMode(w, 1000, 'portrait', config)).toBe('portrait');
      expect(layoutMode(w, 1000, 'landscape', config)).toBe('landscape');
    }
  });

  it('the edges of the band switch the mode', () => {
    expect(layoutMode(1250, 1000, 'portrait', config)).toBe('landscape');
    expect(layoutMode(1149, 1000, 'landscape', config)).toBe('portrait');
  });

  it('a window jittering around the threshold does not flicker', () => {
    let mode = layoutMode(1210, 1000, null, config);
    for (const w of [1190, 1215, 1185, 1230, 1170, 1240]) mode = layoutMode(w, 1000, mode, config);
    expect(mode).toBe('landscape');
  });

  it('a turn of the tablet and of the phone flips the mode', () => {
    expect(layoutMode(1024, 768, 'portrait', config)).toBe('landscape');
    expect(layoutMode(768, 1024, 'landscape', config)).toBe('portrait');
    expect(layoutMode(915, 412, 'portrait', config)).toBe('landscape');
    expect(layoutMode(412, 915, 'landscape', config)).toBe('portrait');
  });

  it('an empty window keeps the mode (a hidden iframe reports 0×0)', () => {
    expect(layoutMode(0, 0, 'landscape', config)).toBe('landscape');
    expect(layoutMode(0, 500, null, config)).toBe('portrait');
  });
});
