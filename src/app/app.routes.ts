import { Routes } from '@angular/router';
import { canLeaveItemForm } from './components/item-mutation-feedback';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./components/home/home.component').then((m) => m.HomeComponent),
  },
  {
    path: 'items',
    loadComponent: () =>
      import('./components/item-list/item-list.component').then((m) => m.ItemListComponent),
  },
  {
    path: 'items/add',
    canDeactivate: [canLeaveItemForm],
    loadComponent: () =>
      import('./components/add-item/add-item.component').then((m) => m.AddItemComponent),
  },
  {
    path: 'items/:id',
    loadComponent: () =>
      import('./components/item-view/item-view.component').then((m) => m.ItemViewComponent),
  },
  {
    path: 'items/:id/edit',
    canDeactivate: [canLeaveItemForm],
    loadComponent: () =>
      import('./components/item-detail/item-detail.component').then((m) => m.ItemDetailComponent),
  },
  {
    path: 'groups',
    loadComponent: () =>
      import('./components/group-manager/group-manager.component').then(
        (m) => m.GroupManagerComponent,
      ),
  },
  {
    path: 'history',
    loadComponent: () =>
      import('./components/watch-history/watch-history.component').then(
        (m) => m.WatchHistoryComponent,
      ),
  },
  {
    path: 'stats',
    loadComponent: () => import('./components/stats/stats.component').then((m) => m.StatsComponent),
  },
  {
    path: 'stats/wrapped/:year',
    loadComponent: () =>
      import('./components/wrapped/wrapped.component').then((m) => m.WrappedComponent),
  },
  {
    path: 'settings',
    loadComponent: () =>
      import('./components/settings/settings.component').then((m) => m.SettingsComponent),
  },
];
