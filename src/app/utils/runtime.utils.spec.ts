import { runtimeLabel } from './runtime.utils';

function details(runtimeMinutes?: number) {
  return { source: 'tmdb' as const, id: 1, genres: [], runtimeMinutes };
}

describe('runtimeLabel', () => {
  it.each([
    [1, '1 min'],
    [45, '45 min'],
    [60, '1 h'],
    [112, '1 h 52 min'],
    [120, '2 h'],
  ])('writes a movie of %i minutes as "%s"', (minutes, expected) => {
    expect(runtimeLabel({ type: 'movie', details: details(minutes) })).toBe(expected);
  });

  it.each(['series', 'ova', 'ona'] as const)('is per episode for type %s', (type) => {
    expect(runtimeLabel({ type, details: details(24) })).toBe('24 min per episode');
    expect(runtimeLabel({ type, details: details(63) })).toBe('1 h 3 min per episode');
  });

  it('is left out when no runtime is stored', () => {
    expect(runtimeLabel({ type: 'movie' })).toBeNull();
    expect(runtimeLabel({ type: 'series', details: details() })).toBeNull();
  });
});
