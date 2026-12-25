import { ReadonlyItem } from '../../models/item.model';
import { YearSummary } from '../../domain/year-summary';
import { plural } from '../../utils/text.utils';
import { describeViewerType } from '../stats/stats-viewer-type/viewer-type-text';
import { isRunningYear, yearLabel } from './year-label';

type WatchTime = NonNullable<YearSummary['watchTime']>;

const lead = (text: string) => ({ kind: 'lead' as const, text });
const big = (text: string) => ({ kind: 'big' as const, text });
const title = (text: string) => ({ kind: 'title' as const, text });
const note = (text: string) => ({ kind: 'note' as const, text });
const poster = (item: ReadonlyItem) => ({ kind: 'poster' as const, item });
const months = (counts: number[]) => ({ kind: 'months' as const, counts });
const genres = (hours: WatchTime['topGenres']) => ({ kind: 'genres' as const, hours });

function formatDay(date: Date, weekday?: 'long') {
  return date.toLocaleDateString('en-US', { weekday, month: 'long', day: 'numeric' });
}

function describeCounts({ episodes, movies }: { episodes: number; movies: number }) {
  return [
    ...(episodes > 0 ? [plural(episodes, 'episode', 'episodes')] : []),
    ...(movies > 0 ? [plural(movies, 'movie', 'movies')] : []),
  ].join(' and ');
}

function describeDuration(hours: number) {
  const wholeHours = Math.round(hours);
  if (wholeHours === 0) {
    const minutes = Math.max(1, Math.round(hours * 60));
    return { amount: minutes, unit: minutes === 1 ? 'minute.' : 'minutes.' };
  }
  const unit = wholeHours === 1 ? 'hour.' : 'hours.';
  const days = Math.floor(wholeHours / 24);
  const rest = wholeHours % 24;
  if (days === 0) return { amount: wholeHours, unit };
  const fullDays =
    rest >= 18
      ? `almost ${plural(days + 1, 'full day', 'full days')}`
      : `${rest > 0 ? 'more than ' : ''}${plural(days, 'full day', 'full days')}`;
  return { amount: wholeHours, unit: `${unit} That is ${fullDays}.` };
}

function describeMissingRuntimes({ missingRuntimeCount: count }: WatchTime) {
  if (count === 0) return [];
  return [
    note(
      count === 1
        ? '1 watched title has no runtime and is not counted.'
        : `${count} watched titles have no runtime and are not counted.`,
    ),
  ];
}

function describeBiggestDay({ episodes, movies, top }: YearSummary['biggestDay']) {
  const isOnlyTitle = top.count === episodes + movies;
  if (top.episodic) {
    const topEpisodes = `${plural(top.count, 'episode', 'episodes')} of ${top.title}`;
    if (isOnlyTitle) return topEpisodes;
    if (movies === 0 && top.count > 1) {
      return `${plural(episodes, 'episode', 'episodes')}, ${top.count} of them ${top.title}`;
    }
    return `${describeCounts({ episodes, movies })}, including ${topEpisodes}`;
  }
  const topMovie = top.count > 1 ? `${top.title} ${top.count} times` : top.title;
  if (isOnlyTitle) return top.count > 1 ? topMovie : `1 movie, ${top.title}`;
  return `${describeCounts({ episodes, movies })}, including ${topMovie}`;
}

function describeHitRate(hitRate: number) {
  if (hitRate >= 75) return 'The app knows you well.';
  if (hitRate >= 40) return 'The app knows you a little.';
  return 'You know best what you want.';
}

function describeWatch({ date, title: name, season, episode }: YearSummary['first']) {
  const place = [
    ...(season && season > 1 ? [`season ${season}`] : []),
    ...(episode ? [`episode ${episode}`] : []),
  ];
  return [title(name), note([formatDay(date), ...place].join(', '))];
}

function describeFirstAndLatest({ year, first, latest }: YearSummary) {
  const isRunning = isRunningYear(year);
  if (!latest) {
    return [
      lead(isRunning ? 'Your only watch so far' : 'Your only watch'),
      ...describeWatch(first),
    ];
  }
  return [
    lead('It started with'),
    ...describeWatch(first),
    lead(isRunning ? 'and most recently you watched' : 'and it ended with'),
    ...describeWatch(latest),
  ];
}

function lowerCaseWords(name: string) {
  return name.replace(/\b[A-Z](?=[a-z])/g, (letter) => letter.toLowerCase());
}

export function buildCards(summary: YearSummary) {
  const { year, topShow, longestGap, watchTime, recommendations } = summary;
  const viewerType = summary.viewerType && describeViewerType(summary.viewerType);
  const duration = watchTime && describeDuration(watchTime.hours);
  return [
    {
      id: 'total' as const,
      blocks: [
        lead(yearLabel(year)),
        big(`${summary.episodes + summary.movies}`),
        lead(describeCounts(summary)),
        months(summary.months),
      ],
    },
    duration && {
      id: 'hours' as const,
      blocks: [
        lead('You watched for about'),
        big(`${duration.amount}`),
        lead(duration.unit),
        ...describeMissingRuntimes(watchTime),
      ],
    },
    topShow && {
      id: 'top-show' as const,
      blocks: [
        lead('Your top show'),
        poster(topShow.item),
        title(topShow.item.title),
        lead(
          `${plural(topShow.count, 'episode', 'episodes')}${topShow.beatsOthers ? ', more than any other title' : ''}`,
        ),
      ],
    },
    watchTime &&
      watchTime.topGenres.length > 0 && {
        id: 'genres' as const,
        blocks: [
          title(`Mostly ${lowerCaseWords(watchTime.topGenres[0].name)}`),
          ...describeMissingRuntimes(watchTime),
          genres(watchTime.topGenres),
        ],
      },
    {
      id: 'biggest-day' as const,
      blocks: [
        lead('Your biggest day'),
        title(formatDay(summary.biggestDay.date, 'long')),
        lead(describeBiggestDay(summary.biggestDay)),
      ],
    },
    longestGap && {
      id: 'gap' as const,
      blocks: [
        lead('Then, silence'),
        big(`${longestGap.days}`),
        lead(
          `days without watching anything, between ${formatDay(longestGap.from)} and ${formatDay(longestGap.to)}`,
        ),
      ],
    },
    recommendations && {
      id: 'recommendations' as const,
      blocks: [
        lead('You followed'),
        big(`${recommendations.hitRate}%`),
        lead(`of the recommendations. ${describeHitRate(recommendations.hitRate)}`),
      ],
    },
    { id: 'first-and-latest' as const, blocks: describeFirstAndLatest(summary) },
    viewerType && {
      id: 'viewer-type' as const,
      blocks: [
        lead(`In ${year} you were ${/^[AEIOU]/.test(viewerType.name) ? 'an' : 'a'}`),
        title(viewerType.name),
        lead(viewerType.sentence),
        note(viewerType.numbers),
      ],
    },
  ].filter((card) => !!card);
}

export type WrappedCard = ReturnType<typeof buildCards>[number];
