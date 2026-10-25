import Phaser from 'phaser';
import { fetchManifest } from '../presentation/art-manifest';
import { BASE_HEIGHT, BASE_WIDTH } from '../presentation/layout';
import { SpikeScene } from './spike-scene';

/** /spike/ lives one level below the site root. */
const ROOT = new URL('../', location.href);
const bar = document.getElementById('bar') as HTMLElement;

type CanvasMode = 360 | 720;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function row(label: string, ...controls: Node[]): HTMLElement {
  return el('div', { className: 'row' }, el('b', {}, label), ...controls);
}

function button(text: string, onClick: () => void, pressed?: boolean): HTMLButtonElement {
  const b = el('button', { type: 'button' }, text);
  if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
  b.addEventListener('click', onClick);
  return b;
}

function slider(
  min: number,
  max: number,
  value: number,
  step: number,
  onInput: (v: number) => void,
) {
  const input = el('input', {
    type: 'range',
    min: String(min),
    max: String(max),
    step: String(step),
  });
  input.value = String(value);
  input.addEventListener('input', () => onInput(Number(input.value)));
  return input;
}

async function main(): Promise<void> {
  const mode: CanvasMode = new URLSearchParams(location.search).get('canvas') === '720' ? 720 : 360;
  const zoom = mode === 720 ? 2 : 1;
  const manifest = await fetchManifest(ROOT);
  const scene = new SpikeScene({ manifest, root: ROOT, zoom });

  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent: 'game',
    width: BASE_WIDTH * zoom,
    height: BASE_HEIGHT * zoom,
    backgroundColor: '#6fa86a',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene,
  });
  (window as unknown as { __spike: unknown }).__spike = { game, scene };

  const stats = el('pre', { id: 'stats' });
  const switchCanvas = (next: CanvasMode) => {
    const q = new URLSearchParams(location.search);
    q.set('canvas', String(next));
    location.search = q.toString();
  };

  const paletteButtons = manifest.palettes.map((p) => {
    const b = button(
      p.ad ? `${p.name} (lazy)` : p.name,
      async () => {
        await scene.setPalette(p.id);
        for (const other of paletteButtons) other.setAttribute('aria-pressed', String(other === b));
      },
      p.id === manifest.defaultPalette,
    );
    return b;
  });

  bar.append(
    row(
      'Канвас',
      button('360×640', () => switchCanvas(360), mode === 360),
      button('720×1280 ×2', () => switchCanvas(720), mode === 720),
    ),
    row(
      'Шторка',
      slider(0, 100, 0, 1, (v) => scene.setCurtain(v / 100)),
      button('▶', () => scene.playCurtain()),
    ),
    row(
      'Кисть',
      slider(4, 30, 12, 1, (v) => scene.setBrush(v)),
      button('Сброс пятен', () => scene.resetStains()),
    ),
    row('Палитра', ...paletteButtons),
    row(
      'Сверка',
      button('пиксели vs сетка', async () => {
        const result = await scene.measureStains();
        verdict.textContent = result
          .map(
            (r) =>
              `${r.id}: сетка ${(r.grid * 100).toFixed(0)}% / пиксели ${(r.pixels * 100).toFixed(0)}%`,
          )
          .join('\n');
      }),
    ),
    stats,
  );
  const verdict = el('pre', { id: 'verdict' });
  verdict.style.cssText =
    'margin:0;font:11px/1.35 ui-monospace,monospace;color:#ffd24d;white-space:pre-wrap';
  bar.append(verdict);

  setInterval(() => {
    const s = scene.stats();
    const canvas = game.canvas;
    const css = canvas.getBoundingClientRect();
    stats.textContent = [
      `DPR ${window.devicePixelRatio} · буфер ${canvas.width}×${canvas.height} · на экране ${css.width.toFixed(0)}×${css.height.toFixed(0)} css`,
      `буфер/экран по ширине: ${(canvas.width / css.width / window.devicePixelRatio).toFixed(2)} (1.00 = пиксель в пиксель) · FPS ${s.fps.toFixed(0)}`,
      `пятна: ${s.stains.map((x) => `${x.id.replace('stain-', '')} ${(x.progress * 100).toFixed(0)}%`).join(' · ')}`,
    ].join('\n');
  }, 250);
}

main().catch((error: unknown) => {
  bar.append(el('pre', { id: 'stats' }, String(error instanceof Error ? error.stack : error)));
});
