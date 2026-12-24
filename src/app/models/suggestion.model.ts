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
