export const HASH_WIDTH = 17;
export const HASH_HEIGHT = 16;
const SAME_POSTER_MAX_BITS = 45;
const VISIBLE_STEP = 4;
const MIN_VISIBLE_STEPS = 64;

export type PosterHash = readonly boolean[];

export function hashPoster(rgba: Uint8ClampedArray): PosterHash | null {
  const brightness = (pixel: number) =>
    rgba[pixel * 4] * 0.3 + rgba[pixel * 4 + 1] * 0.59 + rgba[pixel * 4 + 2] * 0.11;
  const steps = Array.from({ length: (HASH_WIDTH - 1) * HASH_HEIGHT }, (_, index) => {
    const pixel = index + Math.floor(index / (HASH_WIDTH - 1));
    return brightness(pixel) - brightness(pixel + 1);
  });
  const visibleSteps = steps.filter((step) => Math.abs(step) >= VISIBLE_STEP).length;
  return visibleSteps < MIN_VISIBLE_STEPS ? null : steps.map((step) => step > 0);
}

export function isSamePoster(left: PosterHash, right: PosterHash) {
  return left.filter((bit, index) => bit !== right[index]).length <= SAME_POSTER_MAX_BITS;
}
