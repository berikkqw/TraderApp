import { describe, expect, it } from 'vitest';
import { fromZonedInput, toZonedInput, utcLabel } from './common';

describe('archive financial edit timestamps', () => {
  it.each([-840, -330, 0, 300, 840])('preserves the exact instant and milliseconds at UTC offset %i', offset => {
    const instant = '2026-10-13T23:59:58.731Z';
    expect(fromZonedInput(toZonedInput(instant, offset), offset)).toBe(instant);
  });
  it('converts a wall-clock edit using the configured offset instead of the computer timezone', () => {
    expect(fromZonedInput('2026-10-14T02:30:00.125', 300)).toBe('2026-10-13T21:30:00.125Z');
  });
  it('labels offsets with hours and minutes including negative half-hour offsets', () => {
    expect(utcLabel(-210)).toBe('UTC−03:30');
    expect(utcLabel(300)).toBe('UTC+05:00');
  });
});
