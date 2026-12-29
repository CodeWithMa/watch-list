import { Routes } from '@angular/router';
import { canLeaveItemForm } from './components/item-mutation-feedback';
import { resolveItemTitle } from './page-title';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./components/home/home.component').then((m) => m.HomeComponent),
  },
  {
    path: 'items',
    title: 'Items',
    loadComponent: () =>
      import('./components/item-list/item-list.component').then((m) => m.ItemListComponent),
  },
  {
    path: 'items/add',
    title: 'Add Item',
    canDeactivate: [canLeaveItemForm],
    loadComponent: () =>
      import('./components/add-item/add-item.component').then((m) => m.AddItemComponent),
  },
  {
    path: 'items/:id',
    title: resolveItemTitle,
    loadComponent: () =>
      import('./components/item-view/item-view.component').then((m) => m.ItemViewComponent),
  },
  {
    path: 'items/:id/edit',
    title: resolveItemTitle,
    canDeactivate: [canLeaveItemForm],
    loadComponent: () =>
      import('./components/item-detail/item-detail.component').then((m) => m.ItemDetailComponent),
  },
  {
    path: 'groups',
    title: 'Groups',
    loadComponent: () =>
      import('./components/group-manager/group-manager.component').then(
        (m) => m.GroupManagerComponent,
      ),
  },
  {
    path: 'history',
    title: 'History',
    loadComponent: () =>
      import('./components/watch-history/watch-history.component').then(
        (m) => m.WatchHistoryComponent,
      ),
  },
  {
    path: 'stats',
    title: 'Stats',
    loadComponent: () => import('./components/stats/stats.component').then((m) => m.StatsComponent),
  },
  {
    path: 'stats/wrapped/:year',
    title: 'Wrapped',
    loadComponent: () =>
      import('./components/wrapped/wrapped.component').then((m) => m.WrappedComponent),
  },
  {
    path: 'settings',
    title: 'Settings',
    loadComponent: () =>
      import('./components/settings/settings.component').then((m) => m.SettingsComponent),
  },
];
