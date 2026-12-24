const MERGED_GENRES = new Map([
  ['Science Fiction', ['Sci-Fi']],
  ['Sci-Fi & Fantasy', ['Sci-Fi', 'Fantasy']],
  ['Action & Adventure', ['Action', 'Adventure']],
  ['War & Politics', ['War', 'Politics']],
]);

export function mergeGenres(names: readonly string[]) {
  return new Set(names.flatMap((name) => MERGED_GENRES.get(name) ?? [name]));
}
