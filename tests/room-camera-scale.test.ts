import { describe, expect, it } from 'vitest';
import { CAMERA_SCALE_CAP, FEEL_RANGES } from '../src/application/feel';
import { loadFeelDefaults } from '../src/content';
import { RENDER_ZOOM } from '../src/presentation/layout';
import {
  RENDER_ZOOM as TOOLS_RENDER_ZOOM,
  ROOM_MAX_CAMERA_SCALE,
  ROOM_TEXTURE_SCALE,
  TEXTURE_SCALE,
  textureScaleOf,
} from '../tools/build-art/config.mjs';

describe('room atlas scale against the camera', () => {
  it('uses the same canvas zoom and highest camera scale as the game', () => {
    expect(TOOLS_RENDER_ZOOM).toBe(RENDER_ZOOM);
    expect(ROOM_MAX_CAMERA_SCALE).toBe(CAMERA_SCALE_CAP);
  });

  it('rasterises room atlases at least as fine as the closest zoom is shown on screen', () => {
    expect(ROOM_TEXTURE_SCALE).toBeGreaterThanOrEqual(RENDER_ZOOM * CAMERA_SCALE_CAP);
    expect(textureScaleOf('living')).toBe(ROOM_TEXTURE_SCALE);
  });

  it('keeps the UI and the portraits at the canvas scale: the camera never zooms them', () => {
    expect(textureScaleOf('ui')).toBe(TEXTURE_SCALE);
    expect(textureScaleOf('portraits')).toBe(TEXTURE_SCALE);
    expect(TEXTURE_SCALE).toBe(RENDER_ZOOM);
  });

  it('cannot set a camera scale above the cap with a slider, nor start above it', () => {
    const defaults = loadFeelDefaults();
    for (const key of ['cameraOverviewScale', 'cameraMidScale', 'cameraZoneScale'] as const) {
      expect(FEEL_RANGES[key].max, key).toBeLessThanOrEqual(CAMERA_SCALE_CAP);
      expect(defaults[key], key).toBeLessThanOrEqual(CAMERA_SCALE_CAP);
    }
  });
});
