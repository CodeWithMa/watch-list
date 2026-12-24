import { ItemType, SeasonInfo, SuggestionSource } from './item.model';

export interface Suggestion {
  id: number;
  source: SuggestionSource;
  title: string;
  type: ItemType;
  year?: string;
  overview?: string;
  posterUrl?: string;
  isAdult: boolean;
}

export interface ProviderDetails {
  seasons: SeasonInfo[];
  runtimeMinutes?: number;
  genres: string[];
}

export interface DetailCandidate {
  source: 'anilist' | 'tmdb';
  id: number;
  names: string[];
  type: ItemType;
  year?: number;
  startDate?: string;
  posterUrl?: string;
  isAdult: boolean;
  isAnime: boolean;
  runtimeMinutes?: number;
  genres?: string[];
}
