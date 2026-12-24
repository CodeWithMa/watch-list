import { Injectable, inject, computed } from '@angular/core';
import { StorageService } from './storage.service';
import { Item, ItemDetails, ItemStatus, ItemType, SeriesProgress } from '../models/item.model';
import { HistoryEntry } from '../models/storage.model';
import { freezeReadModel } from '../models/readonly';
import { DEFAULT_GROUP_ID, isEpisodicType } from '../domain/item.constants';
import { needsDetails } from '../domain/detail-match';
import { applyItemEdit, ItemEdit } from '../domain/item-edit';
import { deferralReturnDate, isCurrentEpisode } from '../domain/availability-deferral';
import { recommendForType } from '../domain/recommendation';
import { recordStatusChange } from '../domain/status-history';
import { WatchChange, recordWatchChange, revertWatchChange } from '../domain/watch-change';
import {
  canSnoozeCurrentSeason,
  getCurrentSeason,
  isValidSnoozeCount,
} from '../domain/episode-release';

function advanceSeriesProgress(progress: SeriesProgress) {
  const currentSeasonInfo = progress.seasons.find((s) => s.seasonNumber === progress.season);
  const currentTotal = currentSeasonInfo?.totalEpisodes;

  if (currentTotal !== undefined && currentTotal > 0 && progress.episode >= currentTotal) {
    const sorted = [...progress.seasons].sort((a, b) => a.seasonNumber - b.seasonNumber);
    const next = sorted.find((s) => s.seasonNumber > progress.season);
    if (next) {
      return { progress: { ...progress, season: next.seasonNumber, episode: 1 }, completed: false };
    }
    return { progress, completed: true };
  }

  return { progress: { ...progress, episode: progress.episode + 1 }, completed: false };
}

@Injectable({
  providedIn: 'root',
})
export class WatchListService {
  private storageService = inject(StorageService);

  addItem(item: Omit<Item, 'id' | 'createdAt' | 'watchHistory' | 'statusHistory'>) {
    const id = this.generateId();
    const now = new Date().toISOString();

    const newItem: Item = {
      ...structuredClone(item),
      id,
      createdAt: now,
      watchHistory: [],
      statusHistory: [{ status: item.status, date: now }],
    };

    return this.storageService.mutateWithPoster((draft) => {
      const added = {
        ...newItem,
        groupId: Object.hasOwn(draft.groups, newItem.groupId) ? newItem.groupId : DEFAULT_GROUP_ID,
      };
      draft.items[id] = added;
      return added;
    }, newItem.posterId);
  }

  updateItem(itemId: string, changes: ItemEdit) {
    const edit = structuredClone(changes);
    return this.storageService.mutateWithPoster((draft) => {
      if (!Object.hasOwn(draft.items, itemId)) {
        throw new Error('The edited item no longer exists. Refresh the item list and try again.');
      }
      const current = draft.items[itemId];
      const now = new Date();
      const recommended = recommendForType(current.type, Object.values(draft.items), now.getTime());
      const updated = applyItemEdit(current, edit);
      recordStatusChange(updated, current.status, now.toISOString(), recommended?.id === itemId);
      if (
        current.type !== updated.type ||
        !isEpisodicType(updated.type) ||
        !isCurrentEpisode(updated, current.progress ?? { season: 1, episode: 1 })
      )
        delete updated.availabilityDeferral;
      if (!Object.hasOwn(draft.groups, updated.groupId)) updated.groupId = DEFAULT_GROUP_ID;
      draft.items[itemId] = updated;
    }, edit.posterId);
  }

  fillDetails(lookups: { itemId: string; title: string; type: ItemType; details: ItemDetails }[]) {
    return this.storageService.mutate((draft) =>
      lookups.flatMap(({ itemId, title, type, details }) => {
        const item = Object.hasOwn(draft.items, itemId) ? draft.items[itemId] : undefined;
        if (!item || item.title !== title || item.type !== type || !needsDetails(item)) return [];
        item.details = structuredClone(details);
        return [itemId];
      }),
    );
  }

  deleteItem(itemId: string) {
    return this.storageService.mutate((draft) => {
      if (!Object.hasOwn(draft.items, itemId)) return;
      delete draft.items[itemId];
    });
  }

  markWatched(itemId: string) {
    return this.mutateItem(itemId, (item, date, recommendedId) => {
      const entry = { date, ...(recommendedId && { recommendedId }) };
      if (!isEpisodicType(item.type)) {
        item.status = 'completed';
        item.watchHistory.push(entry);
        return;
      }

      const progress = item.progress || { season: 1, episode: 1, seasons: [] };
      delete item.availabilityDeferral;
      const { progress: newProgress, completed } = advanceSeriesProgress(progress);
      item.status = completed ? 'completed' : 'in-progress';
      item.progress = newProgress;
      item.watchHistory.push({ ...entry, season: progress.season, episode: progress.episode });
    });
  }

  snoozeOneWeek(itemId: string) {
    return this.changeReleaseDelay(itemId, 1);
  }

  deferEpisode(
    itemId: string,
    hours: number,
    expectedEpisode = this.getItemById(itemId)?.progress ?? { season: 1, episode: 1 },
  ) {
    const { season, episode } = expectedEpisode;
    return this.storageService.mutate((draft) => {
      const item = Object.hasOwn(draft.items, itemId) ? draft.items[itemId] : undefined;
      if (!item) throw new Error('The item no longer exists.');
      const until = deferralReturnDate(hours);
      if (!until)
        throw new Error('Enter a positive whole number of hours with a valid return date.');
      if (!isEpisodicType(item.type) || item.status !== 'in-progress') {
        throw new Error('Only a currently watched episode can be deferred.');
      }
      if (!isCurrentEpisode(item, { season, episode })) {
        throw new Error('The current episode changed. Review the recommendation and try again.');
      }
      return recordWatchChange(item, (current) => {
        current.availabilityDeferral = {
          season,
          episode,
          until: until.toISOString(),
        };
      });
    });
  }

  clearDeferral(itemId: string) {
    return this.mutateItem(itemId, (item) => {
      delete item.availabilityDeferral;
    });
  }

  removeOneWeekDelay(itemId: string) {
    return this.changeReleaseDelay(itemId, -1);
  }

  private changeReleaseDelay(itemId: string, change: 1 | -1) {
    return this.mutateItem(itemId, (item) => {
      if (item.status !== 'in-progress' || !item.progress) return;
      const season = getCurrentSeason(item);
      if (!season) return;
      const count = season.snoozeCount ?? 0;
      if (!isValidSnoozeCount(count)) return;
      if (change === 1 ? !canSnoozeCurrentSeason(item) : count === 0) return;

      season.snoozeCount = count + change;
    });
  }

  markCompleted(itemId: string) {
    return this.changeStatus(itemId, 'completed');
  }

  markDropped(itemId: string) {
    return this.changeStatus(itemId, 'dropped');
  }

  markStarted(itemId: string) {
    return this.changeStatus(itemId, 'in-progress');
  }

  markPaused(itemId: string) {
    return this.changeStatus(itemId, 'paused');
  }

  private changeStatus(itemId: string, status: ItemStatus) {
    return this.mutateItem(itemId, (item) => {
      item.status = status;
    });
  }

  private mutateItem(
    itemId: string,
    intent: (item: Item, date: string, recommendedId?: string) => void,
  ) {
    return this.storageService.mutate((draft) => {
      if (!Object.hasOwn(draft.items, itemId)) return undefined;
      return recordWatchChange(draft.items[itemId], (item) => {
        const now = new Date();
        const date = now.toISOString();
        const recommendedId = recommendForType(
          item.type,
          Object.values(draft.items),
          now.getTime(),
        )?.id;
        const previousStatus = item.status;
        intent(item, date, recommendedId);
        recordStatusChange(item, previousStatus, date, recommendedId === itemId);
      });
    });
  }

  revertWatchChange(change: WatchChange) {
    return this.storageService.mutate(
      (draft) =>
        Object.hasOwn(draft.items, change.itemId) &&
        revertWatchChange(draft.items[change.itemId], change),
    );
  }

  getItemById(itemId: string) {
    return this.storageService.getItems().find((item) => item.id === itemId);
  }

  getAllWatchHistory() {
    return this.history();
  }

  private generateId(): string {
    return `item-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
  }

  items = computed(() => {
    const data = this.storageService.getDataSignal()();
    return freezeReadModel(data ? Object.values(data.items) : []);
  });

  inProgressSeries = computed(() =>
    freezeReadModel(
      this.items().filter((i) => isEpisodicType(i.type) && i.status === 'in-progress'),
    ),
  );

  history = computed(() => {
    const data = this.storageService.getDataSignal()();
    if (!data) {
      return freezeReadModel([]);
    }

    const history: HistoryEntry[] = [];

    for (const item of Object.values(data.items)) {
      for (const entry of item.watchHistory) {
        history.push({
          ...entry,
          itemId: item.id,
          itemTitle: item.title,
          itemType: item.type,
        });
      }
    }

    return freezeReadModel(
      history.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    );
  });
}
