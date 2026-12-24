import { HASH_HEIGHT, HASH_WIDTH, hashPoster, isSamePoster } from './poster-hash';

function image(brightnessAt: (column: number, row: number) => number) {
  return new Uint8ClampedArray(
    Array.from({ length: HASH_WIDTH * HASH_HEIGHT }, (_, pixel) => {
      const value = brightnessAt(pixel % HASH_WIDTH, Math.floor(pixel / HASH_WIDTH));
      return [value, value, value, 255];
    }).flat(),
  );
}

describe('hashPoster', () => {
  it('sets a bit for each pixel that is brighter than its right neighbour', () => {
    const hash = hashPoster(image((column, row) => ((column + row) % 2 ? 40 : 200)));
    expect(hash).toHaveLength(256);
    expect(hash?.slice(0, 4)).toEqual([true, false, true, false]);
    expect(hash?.slice(16, 20)).toEqual([false, true, false, true]);
  });

  it('weighs the colors by how bright they look', () => {
    const green = [0, 200, 0, 255];
    const blue = [0, 0, 255, 255];
    const stripes = Array.from({ length: HASH_WIDTH * HASH_HEIGHT }, (_, pixel) =>
      (pixel % HASH_WIDTH) % 2 ? blue : green,
    );
    expect(hashPoster(new Uint8ClampedArray(stripes.flat()))?.slice(0, 2)).toEqual([true, false]);
  });

  it.each([
    ['one color', () => 128],
    ['compression noise', (column: number, row: number) => 128 + ((column * 7 + row * 5) % 3)],
    [
      'a small icon on one color',
      (column: number, row: number) =>
        column > 5 && column < 11 && row > 5 && row < 11 && (column + row) % 2 ? 40 : 200,
    ],
  ])('does not hash an image with only %s', (_, brightnessAt) => {
    expect(hashPoster(image(brightnessAt))).toBeNull();
  });
});

describe('isSamePoster', () => {
  const poster = Array.from({ length: 256 }, (_, index) => index % 3 === 0);
  const withChangedBits = (count: number) =>
    poster.map((bit, index) => (index < count ? !bit : bit));

  it.each([
    [0, true],
    [45, true],
    [46, false],
  ])('reads %i different bits as the same poster: %s', (count, expected) => {
    expect(isSamePoster(poster, withChangedBits(count))).toBe(expected);
  });
});
