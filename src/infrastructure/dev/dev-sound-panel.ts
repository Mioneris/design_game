import {
  MIXER_RANGES,
  SOUND_TUNING,
  type BusKey,
  type SoundBank,
  type SoundKey,
  type SoundPlayer,
  type SoundTuningKey,
} from '../../application/sound-bank';

const SCRUB_DEMO_MS = 1600;
const SCRUB_DEMO_SPEED = 500;

interface Slider {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: () => number;
  readonly set: (value: number) => void;
}

function sliderRow(sliders: HTMLElement, slider: Slider): () => void {
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(slider.min);
  input.max = String(slider.max);
  input.step = String(slider.step);
  const readout = document.createElement('span');
  const show = (): void => {
    input.value = String(slider.value());
    readout.textContent = String(Math.round(slider.value() * 100) / 100);
  };
  input.addEventListener('input', () => {
    slider.set(Number(input.value));
    show();
  });
  show();
  sliders.append(slider.label, input, readout);
  return show;
}

/**
 * The sound section of the dev panel (rule 13): the two buses live, and one sound at a time with
 * its volume, pitch shift and pitch spread, a play button, and a dump of what was moved to paste
 * into content/sounds.json (the clipboard is not there over plain http, so it is a text box).
 */
export function soundSection(sounds: SoundBank, audio: SoundPlayer): HTMLElement {
  const section = document.createElement('div');
  const buses = document.createElement('div');
  buses.className = 'feel';
  for (const bus of ['sfx', 'music'] as BusKey[]) {
    sliderRow(buses, {
      label: `bus ${bus}`,
      ...MIXER_RANGES,
      value: () => sounds.mixer[bus],
      set: (value) => sounds.setBusLevel(bus, value),
    });
  }

  const select = document.createElement('select');
  for (const key of sounds.keys().filter((k) => k !== 'music')) {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = key;
    select.append(option);
  }
  const current = (): SoundKey => select.value as SoundKey;

  const sliders = document.createElement('div');
  sliders.className = 'feel';
  const refreshers = (Object.keys(SOUND_TUNING) as SoundTuningKey[]).map((name) =>
    sliderRow(sliders, {
      ...SOUND_TUNING[name],
      value: () => sounds.get(current())[name],
      set: (value) => sounds.tune(current(), name, value),
    }),
  );
  select.addEventListener('change', () => refreshers.forEach((refresh) => refresh()));

  const play = (): void => {
    if (current() !== 'scrub') return audio.play(current());
    // The brush is a loop that follows the finger: a demo stroke keeps it alive for a moment.
    const until = performance.now() + SCRUB_DEMO_MS;
    const stroke = (): void => {
      if (performance.now() >= until) return audio.scrubStop();
      audio.scrub(SCRUB_DEMO_SPEED);
      setTimeout(stroke, 50);
    };
    stroke();
  };

  const dump = document.createElement('textarea');
  dump.readOnly = true;
  dump.rows = 5;
  dump.style.width = '100%';
  const button = (label: string, onClick: () => void): HTMLButtonElement => {
    const element = document.createElement('button');
    element.textContent = label;
    element.addEventListener('click', onClick);
    return element;
  };
  const row = document.createElement('div');
  row.className = 'row';
  row.append(
    select,
    button('▶', play),
    button('dump tuned', () => (dump.value = JSON.stringify(sounds.tuned(), null, 1))),
  );
  section.append(buses, row, sliders, dump);
  return section;
}
