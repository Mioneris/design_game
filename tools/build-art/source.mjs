// 3.1: reads art/src/<room>/*.svg + *.meta.json, art/palettes/*.json and checks them against art/STYLE.md.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALLOWED_TAGS,
  ART_SRC_DIR,
  COMPANION_ZONES,
  FORBIDDEN_ATTRS,
  LITERAL_COLORS,
  PALETTES_DIR,
  ROOM_PALETTES_DIR,
  THEMES_DIR,
  TOKENS_FILE,
} from './config.mjs';

const HEX = /#[0-9a-fA-F]{6}\b/g;

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** Token registry: placeholder hex -> "material.face". Placeholders must be unique (STYLE §5). */
export function loadTokens(file = TOKENS_FILE) {
  const registry = readJson(file);
  const byHex = new Map();
  const errors = [];
  for (const [material, entry] of Object.entries(registry.materials)) {
    for (const [face, hex] of Object.entries(entry.placeholders)) {
      const key = hex.toLowerCase();
      const token = `${material}.${face}`;
      if (byHex.has(key)) errors.push(`tokens: ${hex} is used by ${byHex.get(key)} and ${token}`);
      byHex.set(key, token);
    }
  }
  return { registry, byHex, errors };
}

/** Palettes from art/palettes/*.json (everything except tokens.json), in a stable order. */
export function loadPalettes(dir = PALETTES_DIR) {
  return readdirSync(dir)
    .filter(
      (name) => name.endsWith('.json') && name !== 'tokens.json' && !name.endsWith('.meta.json'),
    )
    .sort()
    .map((name) => readJson(join(dir, name)));
}

/**
 * Tokens and palettes that belong to one room (`art/src/<room>/palettes/`), or null for a room
 * that uses the shared ones. `tokens.json` names the default palette in `defaultPalette` and may list the display order in `order`.
 */
export function loadRoomPalettes(room, root = ART_SRC_DIR) {
  const dir = join(root, room, ROOM_PALETTES_DIR);
  const file = join(dir, 'tokens.json');
  if (!existsSync(file)) return null;
  const tokens = loadTokens(file);
  // `order` in tokens.json lists the palettes the way they should be shown; the rest follow by name.
  const order = tokens.registry.order ?? [];
  const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length);
  const palettes = loadPalettes(dir).sort((a, b) => rank(a.id) - rank(b.id));
  const defaultPalette = tokens.registry.defaultPalette ?? palettes[0]?.id;
  return { tokens, palettes, defaultPalette, themes: loadThemes(room, root, order) };
}

const facadeRank = (order, theme, id) => {
  const rank = order.indexOf(id.slice(theme.length + 1));
  return rank < 0 ? order.length : rank;
};

/** World themes of a room (`<room>/themes/<theme>/`): one palette per facade, in the room's display order. */
function loadThemes(room, root, order) {
  const dir = join(root, room, THEMES_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((theme) => ({
      theme,
      palettes: loadPalettes(join(dir, theme)).sort(
        (a, b) => facadeRank(order, theme, a.id) - facadeRank(order, theme, b.id),
      ),
    }));
}

/** Palette that must cover every token of the registry, otherwise a face would stay a placeholder. */
export function checkPalette(palette, tokens) {
  const errors = [];
  for (const [material, entry] of Object.entries(tokens.registry.materials)) {
    for (const face of Object.keys(entry.placeholders)) {
      if (!palette.materials?.[material]?.[face]) {
        errors.push(`palette ${palette.id}: missing ${material}.${face}`);
      }
    }
  }
  return errors;
}

/** viewBox "minX minY w h" -> { size, anchor } as the meta must describe it (STYLE §6). */
export function parseViewBox(svg) {
  const match = /viewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!match) return null;
  const [minX, minY, w, h] = match.slice(1).map(Number);
  return { size: [w, h], anchor: [-minX, -minY] };
}

/** Tokens used by a file, as a sorted list of "material.face"; unknown hex values are returned apart. */
export function usedTokens(svg, tokens) {
  const used = new Set();
  const unknown = new Set();
  const literals = new Set(LITERAL_COLORS);
  for (const hex of svg.match(HEX) ?? []) {
    const key = hex.toLowerCase();
    if (tokens.byHex.has(key)) used.add(tokens.byHex.get(key));
    else if (!literals.has(key)) unknown.add(hex);
  }
  return { used: [...used].sort(), unknown: [...unknown] };
}

/** STYLE §3/§6 limits that the pipeline can check on the text of a file. */
export function lintSvg(svg) {
  const problems = [];
  for (const [, tag] of svg.matchAll(/<\s*([a-zA-Z][\w:-]*)/g)) {
    if (!ALLOWED_TAGS.has(tag)) problems.push(`tag <${tag}> is not allowed`);
  }
  for (const attr of FORBIDDEN_ATTRS) {
    if (new RegExp(`\\s${attr}\\s*=`).test(svg)) problems.push(`attribute ${attr} is not allowed`);
  }
  return [...new Set(problems)];
}

const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Reads one room directory. Returns { assets, errors, warnings }.
 * errors stop the build (the file cannot become a frame); warnings are deviations from STYLE.md
 * that go to the report as questions for the headquarters.
 */
export function loadRoom(room, tokens, root = ART_SRC_DIR, sub = '') {
  const dir = join(root, room, sub);
  const assets = [];
  const errors = [];
  const warnings = [];
  const files = readdirSync(dir).filter((name) => name.endsWith('.svg'));
  for (const file of files.sort()) {
    const id = file.slice(0, -'.svg'.length);
    const metaFile = join(dir, `${id}.meta.json`);
    const at = `${room}/${id}`;
    if (!existsSync(metaFile)) {
      errors.push(`${at}: no ${id}.meta.json`);
      continue;
    }
    const svg = readFileSync(join(dir, file), 'utf8');
    const read = readJson(metaFile);
    const bound = COMPANION_ZONES[room]?.[id];
    const meta = bound ? { ...read, zone: bound } : read;
    let broken = false;
    const fail = (message) => {
      errors.push(`${at}: ${message}`);
      broken = true;
    };
    if (meta.id !== id) fail(`meta.id "${meta.id}" differs from the file name`);
    if (meta.file !== file) warnings.push(`${at}: meta.file "${meta.file}" differs from ${file}`);
    if (meta.room !== room)
      warnings.push(`${at}: meta.room "${meta.room}" differs from the folder`);

    const box = parseViewBox(svg);
    if (!box) fail('no viewBox');
    else {
      if (!sameList(box.size, meta.size))
        fail(`viewBox size ${box.size} != meta.size ${meta.size}`);
      if (!sameList(box.anchor, meta.anchor)) {
        fail(`viewBox anchor ${box.anchor} != meta.anchor ${meta.anchor}`);
      }
    }
    for (const problem of lintSvg(svg)) warnings.push(`${at}: ${problem}`);

    const { used, unknown } = usedTokens(svg, tokens);
    if (unknown.length) fail(`colours that are not tokens: ${unknown.join(', ')}`);
    if (!sameList(used, [...(meta.tokens ?? [])].sort())) {
      warnings.push(`${at}: meta.tokens differ from the file (file uses ${used.join(' ')})`);
    }
    if (meta.interaction?.type === 'erase' && !meta.interaction.hit?.length) {
      fail('erase interaction without hit polygon');
    }
    if (!broken) assets.push({ id, room, svg, meta });
  }
  return { assets, errors, warnings };
}

/** Room folders under art/src. */
export function listRooms(root = ART_SRC_DIR) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}
