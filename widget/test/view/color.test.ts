import { expect, it } from 'vitest';
import { contrast, textColorOn } from '../../src/view/color';

it.each(['#043282', '#ffffff', '#000000', '#ffd400', '#0fae86', '#7c68ee', '#808080'])('text on %s is easy to read', (color) =>
  expect(contrast(color, textColorOn(color))).toBeGreaterThanOrEqual(4.5));

it('measures contrast as WCAG does', () => expect(contrast('#000000', '#ffffff')).toBeCloseTo(21));
