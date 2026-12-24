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

export function matchDetails(
  item: Pick<ReadonlyItem, 'title' | 'type' | 'progress'>,
  candidates: DetailCandidate[],
): DetailMatch {
  if (!candidates.length) return { kind: 'none' };

  const title = normalizeName(item.title);
  const isExact = ({ type, names }: DetailCandidate) =>
    type === item.type && names.some((name) => normalizeName(name) === title);
  const allExact = candidates.filter(isExact);
  const exact = allExact.filter(
    (candidate) =>
      !(candidate.source === 'tmdb' && candidate.isAnime) ||
      !allExact.some(
        (other) => other.source === 'anilist' && yearsAgree(candidate.year, other.year),
      ),
  );

  const start = savedStartDate(item);
  if (exact.length === 1) {
    const startYear = start ? Number(start.slice(0, 4)) : undefined;
    if (yearsAgree(startYear, exact[0].year)) return { kind: 'match', candidate: exact[0] };
  } else if (start) {
    const sameStart = exact.filter(({ startDate }) => startsWithinTolerance(start, startDate));
    if (sameStart.length === 1) return { kind: 'match', candidate: sameStart[0] };
  }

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

function savedStartDate({ progress }: Pick<ReadonlyItem, 'progress'>) {
  const [first] = [...(progress?.seasons ?? [])].sort((a, b) => a.seasonNumber - b.seasonNumber);
  return first?.firstEpisodeAirDate;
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
