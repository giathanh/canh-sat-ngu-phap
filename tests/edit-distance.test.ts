import { describe, expect, it } from 'vitest';
import { isOneEditApart } from '../src/shared/edit-distance';

describe('isOneEditApart', () => {
  it.each([
    ['verybody', 'everybody', true],
    ['everbody', 'everybody', true],
    ['Teh', 'ten', true],
    ['verymuch', 'overmuch', false],
    ['bestfriend', 'befriend', false],
    ['same', 'Same', false],
  ])('%s -> %s: %s', (a, b, expected) => {
    expect(isOneEditApart(a, b)).toBe(expected);
    expect(isOneEditApart(b, a)).toBe(expected);
  });
});
