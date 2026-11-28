import type { RandInt } from '@felt/engine';

const RANGE = 2 ** 32;

/** Unbiased integers from `crypto.getRandomValues` (page and worker alike). */
export const secureRandInt: RandInt = (maxExclusive) => {
  if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > RANGE) {
    throw new RangeError(`invalid bound ${maxExclusive}`);
  }
  // Values past the last whole multiple would favour the low results: draw again.
  const limit = RANGE - (RANGE % maxExclusive);
  const word = new Uint32Array(1);
  do crypto.getRandomValues(word);
  while (word[0]! >= limit);
  return word[0]! % maxExclusive;
};
