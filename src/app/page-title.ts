import { inject, Injectable } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { ProviderSettingsService } from './services/provider-settings.service';
import { WatchListService } from './services/watch-list.service';

@Injectable()
export class PageTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot) {
    const pageTitle = this.buildTitle(snapshot);
    this.title.setTitle(pageTitle ? `${pageTitle} · Watch List` : 'Watch List');
  }
}

export function resolveItemTitle(route: ActivatedRouteSnapshot) {
  const item = inject(WatchListService)
    .items()
    .find(({ id }) => id === route.params['id']);
  const showsAdultTitles = inject(ProviderSettingsService).settings().adultDisplayMode === 'show';
  return item && (!item.isAdult || showsAdultTitles) ? item.title : 'Item';
}
