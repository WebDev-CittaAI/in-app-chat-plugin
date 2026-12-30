import { setAttributes } from './dom';

const SVG = 'http://www.w3.org/2000/svg';

const PATHS = {
  chat: ['M21 11.5a8.4 8.4 0 0 1-9 8.4 9.6 9.6 0 0 1-4-.9L3 21l1.9-4.6A8.2 8.2 0 0 1 3 11.5 8.7 8.7 0 0 1 12 3a8.7 8.7 0 0 1 9 8.5Z'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  back: ['M15 5l-7 7 7 7'],
  send: ['M4 12l16-8-6 16-3-7-7-1Z'],
  waiting: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 7.5V12l3 2'],
  sent: ['M5 12.5l4.5 4.5L19 7.5'],
  twice: ['M2 12.5L6.5 17 16 7.5', 'M11.5 16l1 1L22 7.5'],
} as const;
export type IconName = keyof typeof PATHS;

/** Decoration only: the text for screen readers is next to it. */
export function icon(name: IconName, size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  setAttributes(svg, {
    viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
    'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
  });
  for (const d of PATHS[name]) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
