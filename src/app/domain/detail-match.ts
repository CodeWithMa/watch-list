import { ReadonlyItem, SuggestionSource } from '../models/item.model';
import { DetailCandidate } from '../models/suggestion.model';
import { SUGGESTION_PER_SOURCE_LIMIT } from './suggestion.constants';

const START_DATE_TOLERANCE_MS = 3 * 24 * 60 * 60 * 1000;
const OTHERS_BESIDE_EXACT_LIMIT = 2;
const CHOICE_SOURCES: SuggestionSource[] = ['anilist', 'tmdb'];

export type DetailMatch =
  | { kind: 'match'; candidate: DetailCandidate }
  | { kind: 'choose'; candidates: DetailCandidate[] }
  | { kind: 'none' };

export function needsDetails({ details }: Pick<ReadonlyItem, 'details'>) {
  return !details || (!details.runtimeMinutes && !details.genres.length);
}

export function lookupKey(item: Pick<ReadonlyItem, 'id' | 'title' | 'type' | 'progress'>) {
  return JSON.stringify([item.id, item.type, item.title, premiereDate(item)]);
}

export function matchDetails(
  item: Pick<ReadonlyItem, 'title' | 'type' | 'progress' | 'details'>,
  candidates: DetailCandidate[],
): DetailMatch {
  if (!candidates.length) return { kind: 'none' };

  const title = normalizeName(item.title);
  const isExact = ({ type, names }: DetailCandidate) =>
    type === item.type && names.some((name) => normalizeName(name) === title);
  const allExact = candidates.filter(isExact);
  const start = premiereDate(item);
  const sameStart = preferAnilist(
    allExact.filter(({ startDate }) => start && startsWithinTolerance(start, startDate)),
  );
  const exact = [...new Set([...sameStart, ...preferAnilist(allExact)])];
  const savedYear = start ? Number(start.slice(0, 4)) : item.details?.year;
  const candidate =
    allExact.find(({ source, id }) => source === item.details?.source && id === item.details.id) ??
    (sameStart.length === 1 ? sameStart[0] : undefined) ??
    (exact.length === 1 && yearsAgree(savedYear, exact[0].year) ? exact[0] : undefined);
  if (candidate) return { kind: 'match', candidate };

  const others = candidates.filter((candidate) => !allExact.includes(candidate));
  const othersLimit = exact.length ? OTHERS_BESIDE_EXACT_LIMIT : SUGGESTION_PER_SOURCE_LIMIT;
  return {
    kind: 'choose',
    candidates: [
      ...exact,
      ...CHOICE_SOURCES.flatMap((source) =>
        others.filter((candidate) => candidate.source === source).slice(0, othersLimit),
      ),
    ],
  };
}

function normalizeName(name: string) {
  return name
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function premiereDate({ progress }: Pick<ReadonlyItem, 'progress'>) {
  return progress?.seasons.find(({ seasonNumber }) => seasonNumber === 1)?.firstEpisodeAirDate;
}

function preferAnilist(candidates: DetailCandidate[]) {
  return candidates.filter(
    (candidate) =>
      !(candidate.source === 'tmdb' && candidate.isAnime) ||
      !candidates.some(
        (other) => other.source === 'anilist' && yearsAgree(candidate.year, other.year),
      ),
  );
}

function yearsAgree(left: number | undefined, right: number | undefined) {
  return left === undefined || right === undefined || Math.abs(left - right) <= 1;
}

function startsWithinTolerance(saved: string, startDate: string | undefined) {
  return (
    startDate !== undefined &&
    Math.abs(Date.parse(saved) - Date.parse(startDate)) <= START_DATE_TOLERANCE_MS
  );
}
