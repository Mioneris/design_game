import type Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import { keyOf, type Translate } from '../application/i18n';
import type { RoomTabState, RoomView } from '../application/room-view';
import type { Animator } from './animate';
import { INK, SCREEN } from './layout';
import { roomMark } from './room-mark';
import { growHit, onTap, sinkOnPress, type Button, type UiKit } from './ui-kit';

const DONE_PULSE = 0.06;

export interface HudDeps {
  readonly rooms: readonly string[];
  /** Per room of the order: closed, being played, to come. The tabs show it and do nothing else. */
  readonly tabs: readonly RoomTabState[];
  readonly animator: Animator;
  readonly feel: FeelSettings;
  readonly onDone: () => void;
  /** Back to the hub: the order stays in progress. */
  readonly onBack: () => void;
  /** The gear: the settings over the room (sound, language). */
  readonly onSettings: () => void;
}

/**
 * The fixed parts of the screen: back button, room tabs, the gear of the settings, the counter of the cleaning while the room
 * is dirty, and, once it is clean, the "N of M" zone counter and "Done" (`bottom`, which the scene
 * slides in together with the tray).
 */
export class HudView {
  readonly root: Phaser.GameObjects.Container;
  /** The zone counter and "Done": they belong to the tray's time. */
  readonly bottom: Phaser.GameObjects.Container;
  private readonly cleanPill: Button;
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
    growHit(back, { minW: 48, minH: 48 });
    onTap(back, deps.onBack);
    this.root.add(back);

    // The picture is 30 px; the touch area is a finger wide, as the hub's gear.
    const { settings } = SCREEN;
    const gearHit = scene.add
      .zone(settings.x, settings.y, settings.hit, settings.hit)
      .setInteractive({ useHandCursor: true });
    onTap(gearHit, deps.onSettings);
    this.root.add([kit.image('gear', settings.x, settings.y), gearHit]);

    const tabs = SCREEN.roomTabs;
    let left = tabs.left;
    deps.rooms.forEach((roomTypeId, index) => {
      const state = deps.tabs[index] ?? 'next';
      const on = state === 'active';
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
      // A tab is an indicator, not a button: the rooms of an order are played in their order.
      if (state === 'next') tab.container.setAlpha(0.5);
      if (state === 'done') tab.container.setAlpha(0.8);
      this.root.add(tab.container);
      this.root.add(roomMark(scene, state, left + 6, tabs.y - 9));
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

    this.cleanPill = kit.button({
      id: 'counter-pill',
      x: SCREEN.cleanCounter.x,
      y: SCREEN.cleanCounter.y,
      width: SCREEN.cleanCounter.w,
      label: '',
      color: INK,
      ledge: 2,
    });
    this.root.add(this.cleanPill.container);
    this.bottom = scene.add.container(0, 0, [pill.container]);
    this.root.add(this.bottom);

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
    this.bottom.add(this.done.container);
  }

  update(view: RoomView, t: Translate): void {
    this.counter.setText(t('room.progress', { chosen: view.chosen, total: view.total }));
    this.cleanPill.text.setText(
      t('room.progress', { chosen: view.tasksDone, total: view.tasksTotal }),
    );
    this.cleanPill.container.setVisible(!view.trayVisible);
    this.bottom.setVisible(view.trayVisible);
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
