import { describe, expect, it } from 'vitest';
import { providerText } from '@/shared/lib/providerText';

describe('provider text fields', () => {
  it.each([
    { value: 'Comedy, Family', expected: 'Comedy, Family' },
    { value: '', expected: '' },
    { value: [' Comedy ', 'Family'], expected: 'Comedy, Family' },
    { value: ['Comedy', null, 42, '', ' '], expected: 'Comedy' },
    { value: [], expected: undefined },
    { value: 2020, expected: undefined },
    { value: null, expected: undefined },
    { value: undefined, expected: undefined },
    { value: { name: 'Comedy' }, expected: undefined },
  ])('reads $value', ({ value, expected }) => {
    expect(providerText(value)).toBe(expected);
  });
});
