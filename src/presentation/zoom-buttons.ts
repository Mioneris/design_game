import type Phaser from 'phaser';
import type { CameraState } from './room-camera';
import { SCREEN } from './layout';
import { onTap, sinkOnPress, type Button, type HitSpec, type UiKit } from './ui-kit';

/** Plain minus sign (U+2212): the hyphen is too short to read as a button label. */
const MINUS = '−';
const LABEL_PX = 22;

export interface ZoomButtonsDeps {
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
}

/**
 * "+" and "-" of the room camera, on the kit's secondary button; the label is drawn by the game.
 * They are shown only while the camera takes part (not during the cleaning) and are dimmed at the
 * ends of the zoom levels.
 */
export class ZoomButtons {
  readonly root: Phaser.GameObjects.Container;
  private readonly plus: Button;
  private readonly minus: Button;

  constructor(
    scene: Phaser.Scene,
    kit: UiKit,
    private readonly deps: ZoomButtonsDeps,
  ) {
    const spec = SCREEN.zoomButtons;
    const make = (label: string, y: number, hit: HitSpec, run: () => void): Button => {
      const button = kit.button({
        id: 'btn-secondary',
        x: spec.x,
        y,
        width: spec.width,
        label,
        fontSize: LABEL_PX,
        color: '#3a2f55',
        hit,
      });
      button.container.setScale(spec.scale);
      onTap(button.background, run, sinkOnPress(button.container));
      return button;
    };
    this.plus = make('+', spec.plusY, { minH: 44, bias: 'up', shiftY: -3 }, () =>
      this.deps.onZoomIn(),
    );
    this.minus = make(MINUS, spec.minusY, { minH: 44, bias: 'down', shiftY: 3 }, () =>
      this.deps.onZoomOut(),
    );
    this.root = scene.add.container(0, 0, [this.plus.container, this.minus.container]);
    this.update({ active: false, canZoomIn: false, canZoomOut: false });
  }

  update(state: CameraState): void {
    this.root.setVisible(state.active);
    this.plus.setEnabled(state.active && state.canZoomIn);
    this.minus.setEnabled(state.active && state.canZoomOut);
  }

  destroy(): void {
    this.root.destroy();
  }
}
