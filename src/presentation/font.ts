import '../assets/fonts/fonts.css';

/** A line with both scripts of the game: asking for it makes the browser fetch both font files. */
const SAMPLE = 'Abc Абв';
const WEIGHTS = [400, 700];

/**
 * Phaser draws text onto a canvas and measures it at once, so the font has to be there before the
 * first scene. Resolves when Rubik is ready; a font that fails to load only logs, the text then
 * falls back to the system sans-serif.
 */
export async function loadGameFont(): Promise<void> {
  try {
    await Promise.all(WEIGHTS.map((weight) => document.fonts.load(`${weight} 14px Rubik`, SAMPLE)));
  } catch (error) {
    console.error('[font] Rubik failed to load, using the system font', error);
  }
}
