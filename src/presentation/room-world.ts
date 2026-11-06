import Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { RoomView } from '../application/room-view';
import type { DirtKind, GameContent } from '../domain/content';
import type { ZoneId } from '../domain/ids';
import type { Animator } from './animate';
import { buildItem } from './assemble';
import { atlasTextureKey, compareDrawOrder, type ArtManifest } from './art-manifest';
import type { LocalBox, PeelStripPlan } from './dirt-plan';
import { EraseStain, type Erasable } from './erase-stain';
import { EraseStrip } from './erase-strip';
import { project } from './iso';
import { swapAlphas, type HoldMode } from './parcel-hold';
import { lookKeyOf, planBefore, planRoom, planVariant, zoneBox, type RoomItem } from './room-plan';

/** Scenery is one owner; every zone is another. An owner is rebuilt when what it shows changes. */
const SCENERY = 'scenery';
/** The unmoving part of the "before" room (old shell and furniture, damage); every piece of dirt is an owner of its own. */
const BEFORE_STATIC = 'before-static';
const dirtKey = (taskId: string): string => `dirt:${taskId}`;
/** A new item drops in from this high (base px) while it fades in. */
const APPEAR_DROP = 8;

const HIGHLIGHT_PINK = 0xff4d7d;
const HIGHLIGHT_BEAT_FROM = 0.55;
/** The owner of the golden silhouette of the chosen empty zone (Р7). */
const SILHOUETTE = 'silhouette';
/** The gold of the silhouette: the parcel of a gift's (no art of its own, a tint). */
const SILHOUETTE_GOLD = 0xffd35a;

interface Node {
  item: RoomItem;
  /** What the container shows: the item's container, or the render texture of a stain. */
  display: Phaser.GameObjects.Container | Phaser.GameObjects.RenderTexture;
  readonly stain: Erasable | null;
  readonly stop: () => void;
}

interface Owner {
  readonly signature: string;
  readonly layer: 'before' | 'after';
  nodes: Node[];
}

/** A piece of dirt as the controllers see it: the picture, where it can be grabbed, what it is. */
export interface DirtHandle {
  readonly taskId: string;
  readonly kind: DirtKind;
  readonly display: Phaser.GameObjects.Container | Phaser.GameObjects.RenderTexture;
  /** What the brush erases from: a stain, or a strip of wallpaper or floor. */
  readonly stain: Erasable | null;
  /** Box of the picture against `display`'s position (trash, old furniture). */
  readonly box: LocalBox;
  /** Which strip of the wall or floor this is, out of how many; null for any other dirt. */
  readonly strip: { readonly index: number; readonly count: number } | null;
  /** Where the strip lies and how it is pulled (the plan it was built from); null for any other dirt. */
  readonly peel: PeelStripPlan | null;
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
  /** The "before" room: lies over the "after" room and fades away once the cleaning is done. */
  private readonly before: Phaser.GameObjects.Container;
  /** Pieces of dirt that were handed over for their exit (thrown away, dissolving) fly here, over everything. */
  private readonly leaving: Phaser.GameObjects.Container;
  private readonly ring: Phaser.GameObjects.Graphics;
  private readonly owners = new Map<string, Owner>();
  private readonly stopRing: () => void;
  private readonly unsubscribe: () => void;
  /** What the ring was last asked to show, to redraw it when the switch in the dev panel moves. */
  private shown: { view: RoomView; active: ZoneId | null } | null = null;
  private built = false;
  /** Nodes of the "before" layer that are fading out; the layer keeps them until it is gone. */
  private fading = false;
  /** Zones whose new item is handed to a parcel: built, but not shown as an arrival (see `hold`). */
  private readonly held = new Map<ZoneId, HoldMode>();
  /** Old nodes of a zone whose new pattern is still to fade in (`swap`): they stay drawn until then. */
  private readonly retired = new Map<ZoneId, Node[]>();
  /** Stops the shimmer of the silhouette on screen; null when there is none. */
  private stopSilhouette: (() => void) | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly deps: RoomWorldDeps,
  ) {
    this.items = scene.add.container(0, 0);
    this.before = scene.add.container(0, 0);
    this.ring = scene.add.graphics();
    this.leaving = scene.add.container(0, 0);
    deps.stage.add([this.items, this.before, this.ring, this.leaving]);
    this.stopRing = deps.animator.pulse(
      () => deps.feel.get('highlightPulseMs'),
      (v) => this.ring.setAlpha(HIGHLIGHT_BEAT_FROM + (1 - HIGHLIGHT_BEAT_FROM) * v),
    );
    this.unsubscribe = deps.feel.subscribe((key) => {
      if (key === 'zoneHighlight' && this.shown) this.moveRing(this.shown.view, this.shown.active);
    });
  }

  /**
   * Brings the room in line with the view; the first call builds it without the appear effect.
   * A room that is not clean shows the "before" layer and nothing of the "after" room; once it is
   * clean the "after" room is built underneath and the "before" layer fades out.
   */
  sync(view: RoomView, active: ZoneId | null): void {
    const { manifest, content } = this.deps;
    const dirty = !view.isCleaned;
    const wanted = new Map<
      string,
      { signature: string; layer: Owner['layer']; items: RoomItem[] }
    >();
    // The new room's bare shell lies under the old one from the start: as the old room is cleaned
    // away piece by piece, it shows through (Ф10.6.5), and nothing jumps when the last task is done.
    const fresh = planRoom(manifest, content, view);
    // The loose furniture of the new room (the table with the cat) waits until the room is clean: under
    // a peeled floor it would show through as something strange standing in a dirty room.
    wanted.set(SCENERY, {
      signature: dirty ? 'scenery:waiting' : 'scenery',
      layer: 'after',
      items: dirty ? [] : fresh.filter((item) => item.zoneId === null),
    });
    for (const zone of [...view.zones, ...view.presetZones]) {
      wanted.set(zone.zoneId, {
        signature: zone.selectedVariantId ?? 'shell',
        layer: 'after',
        items: fresh.filter((item) => item.zoneId === zone.zoneId),
      });
    }
    const silhouette = this.silhouetteOf(view, active);
    if (silhouette) wanted.set(SILHOUETTE, silhouette);
    if (dirty) {
      const plan = planBefore(manifest, view, false);
      wanted.set(BEFORE_STATIC, {
        signature: 'static',
        layer: 'before',
        items: plan.filter((item) => !item.dirt),
      });
      for (const item of plan) {
        if (!item.dirt) continue;
        // The signature holds no progress: a stain being erased must not be rebuilt. The strips of
        // a wall are one owner; the strip count is read when the room is built, not after.
        const key = dirtKey(item.dirt.taskId);
        const owner = wanted.get(key);
        if (owner) owner.items.push(item);
        else wanted.set(key, { signature: item.dirt.assetId, layer: 'before', items: [item] });
      }
    }

    const revealing = !dirty && [...this.owners.values()].some((o) => o.layer === 'before');
    const animate = this.built && !revealing;
    const gone: Node[] = [];
    for (const [key, owner] of this.owners) {
      if (wanted.has(key)) continue;
      this.owners.delete(key);
      gone.push(...owner.nodes);
    }
    if (revealing) this.fadeOut(gone);
    else gone.forEach((node) => this.dispose(node));

    for (const [key, next] of wanted) {
      const current = this.owners.get(key);
      // Same picture: kept as it is (a stain half rubbed away, a piece of trash put down elsewhere).
      if (current?.signature === next.signature) continue;
      const hold = this.held.get(key as ZoneId);
      this.replaceNodes(key as ZoneId, current?.nodes ?? [], hold === 'swap');
      const ghost = key === SILHOUETTE;
      const nodes = next.items.map((item) =>
        this.make(item, animate && key !== SCENERY && !hold && !ghost),
      );
      if (hold === 'hide') nodes.forEach((node) => node.display.setVisible(false));
      if (hold === 'swap') nodes.forEach((node) => node.display.setAlpha(0));
      if (ghost) this.shimmer(nodes);
      this.owners.set(key, { signature: next.signature, layer: next.layer, nodes });
    }
    if (!this.owners.has(SILHOUETTE)) this.stopShimmer();
    this.restack();
    this.fadeStatics(view, this.built);
    this.built = true;
    this.moveRing(view, active);
  }

  /**
   * The golden silhouette (Р7): while the room is clean and the chosen zone is empty, the first look
   * of its tray stands there, built from the same parts, gold and see-through. A surface (floor,
   * walls, rug, curtains) is its whole area. Gone once the zone has a look or another zone is chosen.
   */
  private silhouetteOf(
    view: RoomView,
    active: ZoneId | null,
  ): { signature: string; layer: Owner['layer']; items: RoomItem[] } | null {
    if (!this.deps.feel.get('zoneSilhouette') || !view.isCleaned || active === null) return null;
    const zone = view.zones.find((z) => z.zoneId === active);
    if (!zone || zone.selectedVariantId !== null) return null;
    // The first card of the tray that can be put in (a closed card is a lock, its look not loaded).
    const first =
      zone.options.find((o) => o.variantId !== null && (o.kind === 'open' || o.kind === 'trial'))
        ?.variantId ?? null;
    if (first === null) return null;
    const { manifest, content } = this.deps;
    let built: ReturnType<typeof planVariant>;
    try {
      built = planVariant(manifest, content, first, lookKeyOf(view));
    } catch {
      return null;
    }
    return {
      signature: `${active}:${first}`,
      layer: 'after',
      items: [built.item, ...built.companions].map((plan) => ({ plan, zoneId: active })),
    };
  }

  /** The silhouette's look: every part gold, the whole shimmering between the two alphas. */
  private shimmer(nodes: readonly Node[]): void {
    this.stopShimmer();
    const { feel } = this.deps;
    const paint = (object: Phaser.GameObjects.GameObject): void => {
      if (object instanceof Phaser.GameObjects.Container) object.list.forEach(paint);
      else if (object instanceof Phaser.GameObjects.Image) {
        object.setTint(SILHOUETTE_GOLD).setTintMode(Phaser.TintModes.FILL);
      }
    };
    const displays = nodes.map((node) => node.display);
    displays.forEach(paint);
    const low = feel.get('silhouetteAlphaMin');
    displays.forEach((d) => d.setAlpha(low));
    this.stopSilhouette = this.deps.animator.pulse(
      () => feel.get('silhouettePulseMs'),
      (v) => {
        const alpha = low + (feel.get('silhouetteAlphaMax') - low) * v;
        displays.forEach((d) => d.setAlpha(alpha));
      },
    );
  }

  private stopShimmer(): void {
    this.stopSilhouette?.();
    this.stopSilhouette = null;
  }

  /**
   * The old room that no task owns (what is left of the shell, cracks, debris) goes with the work:
   * it thins by a share of the tasks done, so the room is seen getting cleaner with every one. The
   * last task takes the rest in the final wave (`fadeOut`).
   */
  private fadeStatics(view: RoomView, animate: boolean): void {
    const nodes = this.owners.get(BEFORE_STATIC)?.nodes;
    if (!nodes || view.tasks.length === 0) return;
    const done = view.tasks.filter((t) => t.done).length;
    const alpha = 1 - this.deps.feel.get('dirtStepFade') * (done / view.tasks.length);
    const duration = animate ? this.deps.feel.get('dirtFadeMs') : 0;
    for (const node of nodes) {
      this.scene.tweens.killTweensOf(node.display);
      if (duration <= 0) node.display.setAlpha(alpha);
      else this.scene.tweens.add({ targets: node.display, alpha, duration, ease: 'Sine.easeOut' });
    }
  }

  /**
   * The next item of `zone` comes in a parcel: call before `sync`. `hide`: it is built out of sight
   * until `unhold` (the packaging is opaque and the zone is empty before it); `swap`: what the zone
   * shows now stays and the new one is built invisible (see `HoldMode`).
   */
  hold(zone: ZoneId, mode: HoldMode): void {
    this.held.set(zone, mode);
  }

  /** The parcel is open: a hidden item pops in like any new one; a swapped one fades in over the old. */
  unhold(zone: ZoneId): void {
    const mode = this.held.get(zone);
    if (!mode) return;
    this.held.delete(zone);
    if (mode === 'swap') {
      this.fadeSwap(zone);
      return;
    }
    if (mode !== 'hide') return;
    for (const node of this.owners.get(zone)?.nodes ?? []) {
      node.display.setVisible(true);
      this.popIn(node.display as Phaser.GameObjects.Container, true);
    }
  }

  /**
   * The nodes of a zone are replaced: for a `swap` the old ones stay drawn (retired) until the new
   * pattern has faded in; otherwise they go at once, and so does whatever was retired before.
   */
  private replaceNodes(zone: ZoneId, old: readonly Node[], keep: boolean): void {
    const retired = this.retired.get(zone);
    if (keep && !retired) {
      if (old.length > 0) this.retired.set(zone, [...old]);
      return;
    }
    // A swap already waits: the nodes between were never seen, the first old ones stay.
    old.forEach((node) => this.dispose(node));
    if (keep) return;
    retired?.forEach((node) => this.dispose(node));
    this.retired.delete(zone);
  }

  /** The new pattern of a surface comes in over the old one, which then goes. */
  private fadeSwap(zone: ZoneId): void {
    const old = this.retired.get(zone) ?? [];
    this.retired.delete(zone);
    const fresh = this.owners.get(zone)?.nodes ?? [];
    const ms = this.deps.feel.get('surfaceSwapMs');
    const finish = (): void => {
      old.forEach((node) => this.dispose(node));
      this.restack();
    };
    if (ms <= 0) {
      fresh.forEach((node) => node.display.setAlpha(1));
      finish();
      return;
    }
    const alphas = (to: 'incoming' | 'outgoing'): Record<string, unknown> => ({
      alpha: swapAlphas(1)[to],
      duration: ms,
      ease: 'Sine.easeInOut',
    });
    const incoming = fresh.map((node) => node.display);
    if (incoming.length > 0) this.scene.tweens.add({ targets: incoming, ...alphas('incoming') });
    const outgoing = old.map((node) => node.display);
    if (outgoing.length === 0) return;
    this.scene.tweens.add({ targets: outgoing, ...alphas('outgoing'), onComplete: finish });
  }

  /** The pieces of dirt in the room, topmost last: what a finger can pick up or rub. */
  dirt(): DirtHandle[] {
    const handles: (DirtHandle & { plan: RoomItem['plan'] })[] = [];
    for (const owner of this.owners.values()) {
      for (const node of owner.nodes) {
        const dirt = node.item.dirt;
        if (!dirt) continue;
        handles.push({
          taskId: dirt.taskId,
          kind: dirt.kind,
          display: node.display,
          stain: node.stain,
          box: dirt.box,
          strip: dirt.peel ? { index: dirt.peel.index, count: dirt.peel.count } : null,
          peel: dirt.peel,
          plan: node.item.plan,
        });
      }
    }
    return handles.sort((a, b) => compareDrawOrder(a.plan, b.plan));
  }

  /**
   * The middle of a piece of dirt in the stage's coordinates: the picture's box for trash and
   * furniture, the hit polygon for a stain. A wall or floor is its first strip left. Null once the
   * piece is gone.
   */
  dirtCenter(taskId: string): { x: number; y: number } | null {
    const handle = this.dirt()
      .filter((h) => h.taskId === taskId)
      .sort((a, b) => (a.strip?.index ?? 0) - (b.strip?.index ?? 0))[0];
    if (!handle) return null;
    const { display, stain, box } = handle;
    if (stain) {
      const xs = stain.hitArea.map((p) => p[0]);
      const ys = stain.hitArea.map((p) => p[1]);
      return {
        x: stain.origin.x + (Math.min(...xs) + Math.max(...xs)) / 2,
        y: stain.origin.y + (Math.min(...ys) + Math.max(...ys)) / 2,
      };
    }
    return { x: display.x + (box.left + box.right) / 2, y: display.y + (box.top + box.bottom) / 2 };
  }

  /**
   * Hands a piece of dirt over to its caller: it is no longer the room's, stays where it is, and
   * is drawn over everything until the caller destroys it. Call it before reporting the task as
   * done, or the room drops the picture at once.
   */
  release(taskId: string, strip: number | null = null): DirtHandle | null {
    const owner = this.owners.get(dirtKey(taskId));
    const node = owner?.nodes.find((n) => (n.item.dirt?.peel?.index ?? null) === strip);
    const dirt = node?.item.dirt;
    if (!owner || !node || !dirt) return null;
    // The strips of a wall are one owner: it stays until the task is done, minus the strip let go.
    owner.nodes = owner.nodes.filter((n) => n !== node);
    if (owner.nodes.length === 0) this.owners.delete(dirtKey(taskId));
    node.stop();
    this.before.remove(node.display, false);
    this.leaving.add(node.display);
    return {
      taskId,
      kind: dirt.kind,
      display: node.display,
      stain: node.stain,
      box: dirt.box,
      strip: dirt.peel ? { index: dirt.peel.index, count: dirt.peel.count } : null,
      peel: dirt.peel,
    };
  }

  /**
   * Puts another picture in the place of a strip's render texture, so that it keeps its place in the
   * layers: the sheet of wallpaper being pulled takes the strip's place and is sorted like it.
   */
  swapDisplay(taskId: string, strip: number, display: DirtHandle['display']): void {
    const node = this.owners
      .get(dirtKey(taskId))
      ?.nodes.find((n) => (n.item.dirt?.peel?.index ?? null) === strip);
    if (!node) return;
    this.before.replace(node.display, display, false);
    node.display = display;
  }

  /** A piece of trash was put down at another cell: it sorts by the new place from now on. */
  moveDirt(taskId: string, u: number, v: number): void {
    const node = this.owners.get(dirtKey(taskId))?.nodes[0];
    const dirt = node?.item.dirt;
    if (!node || !dirt) return;
    const { plan } = dirt;
    const du = u - plan.place.u;
    const dv = v - plan.place.v;
    const moved = {
      ...dirt,
      plan: { ...plan, place: { u, v, z: 0 }, sortKey: plan.sortKey + du + dv },
    };
    node.item = { ...node.item, plan: moved.plan, dirt: moved };
    this.restack();
  }

  /** Puts a held piece over the rest of the room (sorting is restored at the next `moveDirt`). */
  lift(display: DirtHandle['display']): void {
    this.before.bringToTop(display);
  }

  /** Moves the ring to another zone (or hides it with null). */
  setActive(view: RoomView, active: ZoneId | null): void {
    this.moveRing(view, active);
  }

  destroy(): void {
    this.unsubscribe();
    this.stopRing();
    this.stopShimmer();
    for (const owner of this.owners.values()) owner.nodes.forEach((node) => this.dispose(node));
    this.owners.clear();
    for (const nodes of this.retired.values()) nodes.forEach((node) => this.dispose(node));
    this.retired.clear();
    this.scene.tweens.killTweensOf(this.before);
    this.items.destroy();
    this.before.destroy();
    this.leaving.destroy();
    this.ring.destroy();
  }

  private make(item: RoomItem, appear: boolean): Node {
    const dirt = item.dirt;
    if (dirt?.peel) return this.makeStrip(item, dirt.peel, dirt.taskId);
    if (dirt?.hit) return this.makeStain(item, dirt.hit, dirt.taskId);
    const built = buildItem(this.scene, item.plan);
    const stop = this.deps.animator.attach(built, item.plan.id);
    this.popIn(built.container, appear);
    return { item, display: built.container, stain: null, stop };
  }

  /** A stain is a render texture the brush erases from, so it is not an assembled item. */
  private makeStain(
    item: RoomItem,
    hit: NonNullable<RoomItem['dirt']>['hit'],
    taskId: string,
  ): Node {
    const sprite = item.plan.sprites[0];
    if (!sprite || !hit) throw new Error(`stain ${taskId} has no picture`);
    const stain = new EraseStain(this.scene, {
      id: taskId,
      hit,
      size: sprite.size,
      anchor: sprite.anchor,
      at: project(item.plan.place.u, item.plan.place.v, item.plan.place.z),
      atlasKey: atlasTextureKey(sprite.atlas),
      frame: sprite.frame,
      textureScale: sprite.textureScale,
    });
    return { item, display: stain.rt, stain, stop: () => undefined };
  }

  /** A strip of wallpaper or floor is a render texture of its band, erased like a stain. */
  private makeStrip(
    item: RoomItem,
    peel: NonNullable<NonNullable<RoomItem['dirt']>['peel']>,
    taskId: string,
  ): Node {
    const scale = peel.layers[0]?.textureScale ?? 1;
    const strip = new EraseStrip(this.scene, {
      id: `${taskId}#${peel.index}`,
      anchorAt: peel.anchorAt,
      rect: peel.rect,
      hit: peel.hit,
      layers: peel.layers.map((l) => ({
        atlasKey: atlasTextureKey(l.atlas),
        frame: l.frame,
        left: l.left,
        top: l.top,
      })),
      textureScale: scale,
    });
    return { item, display: strip.rt, stain: strip, stop: () => undefined };
  }

  /** A new item drops in from a little above while it fades in. */
  private popIn(display: Phaser.GameObjects.Container, appear: boolean): void {
    const duration = this.deps.feel.get('itemAppearMs');
    if (!appear || duration <= 0) return;
    const rest = display.y;
    display.setAlpha(0).setY(rest - APPEAR_DROP);
    this.scene.tweens.add({
      targets: display,
      alpha: 1,
      y: rest,
      duration,
      ease: 'Back.easeOut',
    });
  }

  private dispose(node: Node): void {
    node.stop();
    this.scene.tweens.killTweensOf(node.display);
    node.display.destroy();
  }

  /** The final wave takes this long instead of `cleanWaveMs` (the auto-clean ad's wave); null: the usual. */
  waveMs: number | null = null;

  /** The last of the "before" layer goes in the final wave, over the "after" room that is already there. */
  private fadeOut(nodes: readonly Node[]): void {
    const duration = this.waveMs ?? this.deps.feel.get('cleanWaveMs');
    const finish = (): void => {
      nodes.forEach((node) => this.dispose(node));
      this.before.setAlpha(1);
      this.fading = false;
    };
    if (duration <= 0) {
      finish();
      return;
    }
    this.fading = true;
    this.scene.tweens.add({
      targets: this.before,
      alpha: 0,
      duration,
      ease: 'Sine.easeIn',
      onComplete: finish,
    });
  }

  /** Re-adds every container in drawing order, each layer in its own container. */
  private restack(): void {
    const sorted = (layer: Owner['layer']): Node[] =>
      [
        ...[...this.owners.values()]
          .filter((owner) => owner.layer === layer)
          .flatMap((o) => o.nodes),
        // The old pattern of a surface waiting for its parcel is of the "after" room too.
        ...(layer === 'after' ? [...this.retired.values()].flat() : []),
      ].sort((a, b) => compareDrawOrder(a.item.plan, b.item.plan));
    this.items.removeAll(false);
    this.items.add(sorted('after').map((node) => node.display));
    // Faded-out nodes are no longer owned; their layer is left alone until it has gone.
    if (this.fading) return;
    this.before.removeAll(false);
    this.before.add(sorted('before').map((node) => node.display));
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
