import { ReadonlyItem, SuggestionSource } from '../models/item.model';
import { DetailCandidate } from '../models/suggestion.model';
import { SUGGESTION_PER_SOURCE_LIMIT } from './suggestion.constants';

const START_DATE_TOLERANCE_MS = 3 * 24 * 60 * 60 * 1000;
const OTHERS_BESIDE_EXACT_LIMIT = 2;
const CHOICE_SOURCES: SuggestionSource[] = ['anilist', 'tmdb'];

export interface DetailChoice extends DetailCandidate {
  samePoster?: boolean;
}

export type DetailMatch =
  | { kind: 'match'; candidate: DetailCandidate; choices?: DetailChoice[] }
  | { kind: 'choose'; candidates: DetailChoice[] }
  | { kind: 'none' };

export function needsDetails({ details }: Pick<ReadonlyItem, 'details'>) {
  return !details || (!details.runtimeMinutes && !details.genres.length);
}

export function lookupKey(
  item: Pick<ReadonlyItem, 'id' | 'title' | 'type' | 'progress' | 'posterId'>,
) {
  return JSON.stringify([item.id, item.type, item.title, premiereDate(item), item.posterId]);
}

type MatchedItem = Pick<ReadonlyItem, 'title' | 'type' | 'progress' | 'details'>;

export function matchDetails(item: MatchedItem, candidates: DetailCandidate[]): DetailMatch {
  if (!candidates.length) return { kind: 'none' };

  const allExact = onlyExact(item, candidates);
  const start = premiereDate(item);
  const sameStart = preferAnilist(
    allExact.filter(({ startDate }) => start && startsWithinTolerance(start, startDate)),
  );
  const exact = [...new Set([...sameStart, ...preferAnilist(allExact)])];
  const candidate =
    allExact.find(({ source, id }) => source === item.details?.source && id === item.details.id) ??
    (sameStart.length === 1 ? sameStart[0] : undefined) ??
    (exact.length === 1 && yearsAgree(savedYear(item), exact[0].year) ? exact[0] : undefined);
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

export function posterCandidates(
  item: MatchedItem,
  choices: DetailCandidate[],
  candidates: DetailCandidate[],
) {
  return [...new Set([...choices, ...onlyExact(item, candidates)])];
}

export function matchByPoster(
  item: MatchedItem,
  candidates: DetailCandidate[],
  samePoster: DetailCandidate[],
): DetailMatch {
  const choices = [
    ...samePoster.map((candidate) => ({ ...candidate, samePoster: true })),
    ...candidates.filter((candidate) => !samePoster.includes(candidate)),
  ];
  const [candidate, ...ambiguous] = preferAnilist(onlyExact(item, samePoster));
  return candidate && !ambiguous.length && releaseAgrees(item, candidate)
    ? { kind: 'match', candidate, choices }
    : { kind: 'choose', candidates: choices };
}

function releaseAgrees(item: MatchedItem, { startDate, year }: DetailCandidate) {
  const start = premiereDate(item);
  return start && startDate
    ? startsWithinTolerance(start, startDate)
    : yearsAgree(savedYear(item), year);
}

function onlyExact(item: MatchedItem, candidates: DetailCandidate[]) {
  const title = normalizeName(item.title);
  return candidates.filter(
    ({ type, names }) => type === item.type && names.some((name) => normalizeName(name) === title),
  );
}

function savedYear(item: MatchedItem) {
  const start = premiereDate(item);
  return start ? Number(start.slice(0, 4)) : item.details?.year;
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
