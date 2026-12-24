export function parsePositiveInteger(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

export function parseGenres(genres: unknown) {
  if (!Array.isArray(genres)) return [];
  return genres
    .map((genre: unknown) =>
      genre && typeof genre === 'object' && 'name' in genre ? genre.name : genre,
    )
    .filter((name) => typeof name === 'string')
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
}
