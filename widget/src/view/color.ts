export const WHITE = '#ffffff';
const BLACK = '#000000';
const CHANNEL_STARTS = [1, 3, 5];
const CHANNEL_WEIGHTS = [0.2126, 0.7152, 0.0722];

/** Relative luminance, as defined by WCAG 2. */
function luminance(hex: string): number {
  const channels = CHANNEL_STARTS.map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels.reduce((sum, value, i) => sum + value * CHANNEL_WEIGHTS[i], 0);
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** White or black text, whichever is easier to read. One of them always reaches 4.5 : 1. */
export const textColorOn = (color: string): string =>
  contrast(color, WHITE) >= contrast(color, BLACK) ? WHITE : BLACK;
