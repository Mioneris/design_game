// Substitutes the placeholder hex values of a source SVG with the values of one palette (STYLE §5).
const HEX = /#[0-9a-fA-F]{6}\b/g;

/**
 * One pass over the colours, so a substituted value is never substituted again.
 * `#ffffff` and any non-token colour stay as they are.
 */
export function applyPalette(svg, tokens, palette) {
  return svg.replace(HEX, (hex) => {
    const token = tokens.byHex.get(hex.toLowerCase());
    if (!token) return hex;
    const [material, face] = token.split('.');
    return palette.materials[material][face];
  });
}
