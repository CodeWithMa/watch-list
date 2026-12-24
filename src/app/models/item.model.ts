import { DeepReadonly } from './readonly';

export type ReadonlyItem = DeepReadonly<Item>;

export type ItemType = 'series' | 'movie' | 'ova' | 'ona';
export type ItemStatus = 'not-started' | 'in-progress' | 'paused' | 'completed' | 'dropped';

export interface SeasonInfo {
  seasonNumber: number;
  totalEpisodes?: number;
  firstEpisodeAirDate?: string;
  snoozeCount?: number;
}

export interface SeriesProgress {
  season: number;
  episode: number;
  seasons: SeasonInfo[];
}

export interface WatchHistoryEntry {
  date: string;
  season?: number;
  episode?: number;
  recommendedId?: string;
}

export interface StatusChange {
  status: ItemStatus;
  date: string;
  recommended?: true;
}

export interface AvailabilityDeferral {
  season: number;
  episode: number;
  until: string;
}

export type SuggestionSource = 'tmdb' | 'jikan' | 'anilist';

export interface ItemDetails {
  source: SuggestionSource;
  id: number;
  year?: number;
  runtimeMinutes?: number;
  genres: string[];
}

export interface Item {
  id: string;
  type: ItemType;
  title: string;
  groupId: string;
  status: ItemStatus;
  progress?: SeriesProgress;
  availabilityDeferral?: AvailabilityDeferral;
  watchHistory: WatchHistoryEntry[];
  statusHistory?: StatusChange[];
  createdAt: string;
  posterId?: string;
  isAdult: boolean;
  details?: ItemDetails;
}
