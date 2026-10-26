import type Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { RoomView } from '../application/room-view';
import type { GameContent } from '../domain/content';
import type { ZoneId } from '../domain/ids';
import type { Animator } from './animate';
import { buildItem, type BuiltItem } from './assemble';
import { compareDrawOrder, type ArtManifest } from './art-manifest';
import { planRoom, zoneBox, type RoomItem } from './room-plan';

/** Scenery is one owner; every zone is another. An owner is rebuilt when what it shows changes. */
const SCENERY = 'scenery';
/** A new item drops in from this high (base px) while it fades in. */
const APPEAR_DROP = 8;

const HIGHLIGHT_PINK = 0xff4d7d;
const HIGHLIGHT_BEAT_FROM = 0.55;

interface Node {
  readonly item: RoomItem;
  readonly built: BuiltItem;
  readonly stop: () => void;
}

interface Owner {
  readonly signature: string;
  readonly nodes: Node[];
}

export interface RoomWorldDeps {
  readonly manifest: ArtManifest;
  readonly content: GameContent;
  readonly animator: Animator;
  readonly feel: FeelSettings;
  /** The world container the camera moves; the items and the ring live in it. */
  readonly stage: Phaser.GameObjects.Container;
}

/**
 * The isometric room: draws what `planRoom` says, nothing else. Items are built by the assemblers
 * of Ф5.0c, sorted layer then order or sortKey then z (T7), and swapped when a zone's choice
 * changes. The active zone gets a pulsing ring.
 */
export class RoomWorld {
  private readonly items: Phaser.GameObjects.Container;
  private readonly ring: Phaser.GameObjects.Graphics;
  private readonly owners = new Map<string, Owner>();
  private readonly stopRing: () => void;
  private readonly unsubscribe: () => void;
  /** What the ring was last asked to show, to redraw it when the switch in the dev panel moves. */
  private shown: { view: RoomView; active: ZoneId | null } | null = null;
  private built = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly deps: RoomWorldDeps,
  ) {
    this.items = scene.add.container(0, 0);
    this.ring = scene.add.graphics();
    deps.stage.add([this.items, this.ring]);
    this.stopRing = deps.animator.pulse(
      () => deps.feel.get('highlightPulseMs'),
      (v) => this.ring.setAlpha(HIGHLIGHT_BEAT_FROM + (1 - HIGHLIGHT_BEAT_FROM) * v),
    );
    this.unsubscribe = deps.feel.subscribe((key) => {
      if (key === 'zoneHighlight' && this.shown) this.moveRing(this.shown.view, this.shown.active);
    });
  }

  /** Brings the room in line with the view; the first call builds it without the appear effect. */
  sync(view: RoomView, active: ZoneId | null): void {
    const { manifest, content } = this.deps;
    const plan = planRoom(manifest, content, view);
    const animate = this.built;
    const signatures = new Map<string, string>([[SCENERY, 'scenery']]);
    for (const zone of view.zones) {
      signatures.set(zone.zoneId, zone.selectedVariantId ?? 'shell');
    }
    for (const [key, signature] of signatures) {
      const current = this.owners.get(key);
      if (current?.signature === signature) continue;
      current?.nodes.forEach((node) => this.dispose(node));
      const mine = plan.filter((item) => (item.zoneId ?? SCENERY) === key);
      const nodes = mine.map((item) => this.make(item, animate && key !== SCENERY));
      this.owners.set(key, { signature, nodes });
    }
    this.restack();
    this.built = true;
    this.moveRing(view, active);
  }

  /** Moves the ring to another zone (or hides it with null). */
  setActive(view: RoomView, active: ZoneId | null): void {
    this.moveRing(view, active);
  }

  destroy(): void {
    this.unsubscribe();
    this.stopRing();
    for (const owner of this.owners.values()) owner.nodes.forEach((node) => this.dispose(node));
    this.owners.clear();
    this.items.destroy();
    this.ring.destroy();
  }

  private make(item: RoomItem, appear: boolean): Node {
    const built = buildItem(this.scene, item.plan);
    const stop = this.deps.animator.attach(built, item.plan.id);
    const duration = this.deps.feel.get('itemAppearMs');
    if (appear && duration > 0) {
      const rest = built.container.y;
      built.container.setAlpha(0).setY(rest - APPEAR_DROP);
      this.scene.tweens.add({
        targets: built.container,
        alpha: 1,
        y: rest,
        duration,
        ease: 'Back.easeOut',
      });
    }
    return { item, built, stop };
  }

  private dispose(node: Node): void {
    node.stop();
    this.scene.tweens.killTweensOf(node.built.container);
    node.built.container.destroy();
  }

  /** Re-adds every container in drawing order. */
  private restack(): void {
    const nodes = [...this.owners.values()].flatMap((owner) => owner.nodes);
    nodes.sort((a, b) => compareDrawOrder(a.item.plan, b.item.plan));
    this.items.removeAll(false);
    this.items.add(nodes.map((node) => node.built.container));
  }

  private moveRing(view: RoomView, active: ZoneId | null): void {
    this.shown = { view, active };
    this.ring.clear();
    if (!this.deps.feel.get('zoneHighlight')) return;
    const box = active ? zoneBox(this.deps.manifest, this.deps.content, view, active) : null;
    if (!box) return;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    this.ring.fillStyle(0xffffff, 0.22).fillEllipse(cx, cy, box.w, box.h);
    this.ring.lineStyle(3, 0xffffff, 0.55).strokeEllipse(cx, cy, box.w + 6, box.h + 6);
    this.ring.lineStyle(3, HIGHLIGHT_PINK, 1).strokeEllipse(cx, cy, box.w, box.h);
  }
}
