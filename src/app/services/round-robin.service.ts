import { DestroyRef, Injectable, NgZone, inject, computed, effect, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { WatchListService } from './watch-list.service';
import { ReadonlyItem as Item } from '../models/item.model';
import { hasAiredCurrentEpisode, startOfLocalDay } from '../domain/episode-release';
import { activeDeferralUntil } from '../domain/availability-deferral';
import { recommendMovie, recommendSeries } from '../domain/recommendation';

@Injectable({
  providedIn: 'root',
})
export class RoundRobinService {
  private watchListService = inject(WatchListService);
  private document = inject(DOCUMENT);
  private zone = inject(NgZone);
  private destroyRef = inject(DestroyRef);
  private now = signal(Date.now());

  constructor() {
    const window = this.document.defaultView;
    if (!window) return;

    let timer: number;
    const refresh = () => {
      const now = new Date();
      this.now.set(now.getTime());
      window.clearTimeout(timer);
      const midnight = startOfLocalDay(now);
      midnight.setDate(midnight.getDate() + 1);
      const expiries = this.watchListService.items().flatMap((item) => {
        const until = activeDeferralUntil(item, now.getTime());
        return until ? [new Date(until).getTime()] : [];
      });
      const nextRefresh = Math.min(midnight.getTime(), ...expiries);
      this.zone.runOutsideAngular(() => {
        timer = window.setTimeout(refresh, nextRefresh - now.getTime());
      });
    };
    const onVisibilityChange = () => {
      if (this.document.visibilityState === 'visible') refresh();
    };
    refresh();
    effect(refresh);
    window.addEventListener('focus', refresh);
    this.document.addEventListener('visibilitychange', onVisibilityChange);
    this.destroyRef.onDestroy(() => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      this.document.removeEventListener('visibilitychange', onVisibilityChange);
    });
  }

  nextSeries = computed(() => recommendSeries(this.watchListService.items(), this.now()));

  activeDeferralUntil(item: Item) {
    return activeDeferralUntil(item, this.now());
  }

  allDeferredUntil = computed(() => {
    const aired = this.watchListService
      .inProgressSeries()
      .filter((item) => hasAiredCurrentEpisode(item, new Date(this.now())));
    const expiries = aired.map((item) => this.activeDeferralUntil(item));
    if (!expiries.length || expiries.some((until) => !until)) return null;
    return expiries.reduce<string | null>(
      (earliest, until) =>
        !earliest || (until && Date.parse(until) < Date.parse(earliest)) ? until : earliest,
      null,
    );
  });

  nextMovie = computed(() => recommendMovie(this.watchListService.items()));
}
