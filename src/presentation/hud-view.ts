import type Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import { keyOf, type Translate } from '../application/i18n';
import type { RoomView } from '../application/room-view';
import type { Animator } from './animate';
import { INK, SCREEN } from './layout';
import { onTap, sinkOnPress, type Button, type UiKit } from './ui-kit';

const DONE_PULSE = 0.06;

export interface HudDeps {
  readonly rooms: readonly string[];
  readonly current: number;
  readonly animator: Animator;
  readonly feel: FeelSettings;
  readonly onDone: () => void;
  /** Back to the hub: the order stays in progress. */
  readonly onBack: () => void;
}

/** The fixed parts of the screen: back button, room tabs, the "N of M" counter and "Done". */
export class HudView {
  readonly root: Phaser.GameObjects.Container;
  private readonly counter: Phaser.GameObjects.Text;
  private readonly done: Button;
  private stopPulse: (() => void) | null = null;
  private enabled = false;

  constructor(
    scene: Phaser.Scene,
    private readonly kit: UiKit,
    private readonly deps: HudDeps,
    t: Translate,
  ) {
    this.root = scene.add.container(0, 0);
    const back = kit.image('btn-back', SCREEN.back.x, SCREEN.back.y);
    back.setInteractive({ useHandCursor: true });
    onTap(back, deps.onBack);
    this.root.add(back);

    const tabs = SCREEN.roomTabs;
    let left = tabs.left;
    deps.rooms.forEach((roomTypeId, index) => {
      const on = index === deps.current;
      const width = on ? tabs.widthOn : tabs.widthOff;
      const tab = kit.button({
        id: on ? 'tab-on' : 'tab-off',
        x: left + width / 2,
        y: tabs.y + (on ? 0 : 1),
        width,
        label: t(keyOf(`room.${roomTypeId}`)),
        color: on ? '#ffffff' : INK,
        shadow: on,
        ledge: on ? 0 : 3,
      });
      // Other rooms of a multi-room order wait for their art and for Ф10.
      if (!on) tab.container.setAlpha(0.5);
      this.root.add(tab.container);
      left += width + tabs.gap;
    });

    const pill = kit.button({
      id: 'counter-pill',
      x: SCREEN.counter.x,
      y: SCREEN.counter.y,
      width: SCREEN.counter.w,
      label: '',
      color: INK,
      ledge: 2,
    });
    this.counter = pill.text;
    this.root.add(pill.container);

    this.done = kit.button({
      id: 'btn-done',
      x: SCREEN.done.x,
      y: SCREEN.done.y,
      width: SCREEN.done.w,
      label: t('room.done'),
      fontSize: 15,
      shadow: true,
      ledge: 5,
    });
    onTap(this.done.background, deps.onDone, sinkOnPress(this.done.container));
    this.done.setEnabled(false);
    this.root.add(this.done.container);
  }

  update(view: RoomView, t: Translate): void {
    this.counter.setText(t('room.progress', { chosen: view.chosen, total: view.total }));
    this.done.text.setText(t('room.done'));
    this.setDone(view.canFinish);
  }

  destroy(): void {
    this.stopPulse?.();
    this.root.destroy();
  }

  /** "Done" lights up (and beats) once every zone has a variant. */
  private setDone(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    this.done.setEnabled(enabled);
    this.stopPulse?.();
    this.stopPulse = null;
    this.done.container.setScale(1);
    if (!enabled) return;
    this.stopPulse = this.deps.animator.pulse(
      () => this.deps.feel.get('highlightPulseMs'),
      (v) => this.done.container.setScale(1 + DONE_PULSE * v),
    );
  }
}
