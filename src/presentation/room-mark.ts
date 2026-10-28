import type Phaser from 'phaser';
import type { RoomTabState } from '../application/room-view';

const RADIUS = 7;
const GREEN = 0x3fa968;
const PINK = 0xff4d7d;
const GREY = 0x8a8a99;

/**
 * The little badge on a room tab (TZ, «Заказ на две комнаты»): ✓ the room is closed, ● it is being
 * played, ○ it is still to come. Drawn, not typed: the interface font has no check mark. The tab
 * itself is only an indicator, a tap on it does nothing.
 */
export function roomMark(
  scene: Phaser.Scene,
  state: RoomTabState,
  x: number,
  y: number,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  if (state === 'done') {
    g.fillStyle(GREEN, 1).fillCircle(0, 0, RADIUS);
    g.lineStyle(2, 0xffffff, 1).beginPath();
    g.moveTo(-3.5, 0.5).lineTo(-1, 3).lineTo(3.5, -2.5).strokePath();
  } else if (state === 'active') {
    g.fillStyle(0xffffff, 1).fillCircle(0, 0, RADIUS);
    g.fillStyle(PINK, 1).fillCircle(0, 0, RADIUS - 2.5);
  } else {
    g.fillStyle(0xffffff, 1).fillCircle(0, 0, RADIUS);
    g.lineStyle(2, GREY, 1).strokeCircle(0, 0, RADIUS - 1);
  }
  return g;
}
