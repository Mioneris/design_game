// The audit's text: the table of feel.json against docs/FEEL.md and the markdown of the browser checks.
import { readFileSync } from 'node:fs';
import { classify } from './ranges.mjs';

export function readFeel(root = process.cwd()) {
  return JSON.parse(readFileSync(`${root}/src/content/feel.json`, 'utf8'));
}

const fmt = (v) => (typeof v === 'number' ? String(v) : String(v));

/** @returns {{ markdown: string, outside: string[], withoutRow: string[] }} */
export function rangeTable(feel) {
  const lines = [
    '| Ключ | Значение | Строка docs/FEEL.md (диапазон) | Строка названа | Вердикт |',
    '| --- | --- | --- | --- | --- |',
  ];
  const outside = [];
  const withoutRow = [];
  for (const [key, value] of Object.entries(feel)) {
    if (key === 'todo') continue;
    const c = classify(key, value);
    if (c.kind === 'boolean' || c.kind === 'skip') {
      lines.push(`| \`${key}\` | ${fmt(value)} | — | — | флаг, не число |`);
    } else if (c.kind === 'etalon') {
      lines.push(
        `| \`${key}\` | ${fmt(value)} | эталон (${c.value}) — ${c.source} | эталон | ${c.inside ? 'по эталону' : '**не по эталону**'} |`,
      );
      if (!c.inside) outside.push(`${key} = ${value} (эталон ${c.value}: ${c.source})`);
    } else if (c.kind === 'norow') {
      withoutRow.push(key);
      lines.push(`| \`${key}\` | ${fmt(value)} | нет строки | — | не в таблице |`);
    } else {
      const unit = c.max <= 1 ? '' : '';
      lines.push(
        `| \`${key}\` | ${fmt(value)} | ${c.row} (${c.min}–${c.max}${unit}) | ${c.how === 'named' ? 'да' : 'по аналогии'} | ${c.inside ? 'в диапазоне' : '**вне**'} |`,
      );
      if (!c.inside) outside.push(`${key} = ${value} (${c.row} ${c.min}–${c.max})`);
    }
  }
  return { markdown: lines.join('\n'), outside, withoutRow };
}
