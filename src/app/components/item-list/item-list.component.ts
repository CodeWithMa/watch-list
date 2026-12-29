import { Component, computed, inject, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { FormsModule } from '@angular/forms';
import { WatchListService } from '../../services/watch-list.service';
import { GroupService } from '../../services/group.service';
import { ItemSortService } from '../../services/item-sort.service';
import {
  ITEM_STATUSES,
  ITEM_STATUS_LABELS,
  ITEM_TYPES,
  ITEM_TYPE_LABELS,
} from '../../domain/item.constants';
import { statusButtonClass, FilterStatus } from '../../utils/status.utils';
import { typeButtonClass, FilterType } from '../../utils/type.utils';
import {
  SORT_DIRECTION_LABELS,
  SORT_FIELDS,
  SORT_FIELD_LABELS,
  SortField,
  sortItems,
} from '../../utils/sort.utils';

import { ItemCardComponent } from '../item-card/item-card.component';
import { ProviderSettingsService } from '../../services/provider-settings.service';

@Component({
  selector: 'app-item-list',
  imports: [FormsModule, RouterLink, ItemCardComponent],
  template: `
    <div>
      <div class="flex justify-between items-center mb-5 gap-3 flex-wrap">
        <h1 class="page-title">All Items</h1>
        <div class="flex gap-2 flex-wrap items-center">
          <div class="flex items-center gap-1">
            <select
              [ngModel]="sortField()"
              (ngModelChange)="setSortField($event)"
              aria-label="Sort by"
              class="form-control w-auto"
            >
              @for (field of sortFields; track field) {
                <option [value]="field">{{ sortFieldLabels[field] }}</option>
              }
            </select>
            <button
              type="button"
              (click)="toggleSortDirection()"
              [attr.aria-label]="'Sort direction: ' + sortDirectionLabels[sortDirection()]"
              [attr.title]="sortDirectionLabels[sortDirection()]"
              class="btn w-8 px-0"
            >
              @if (sortDirection() === 'desc') {
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 19V5" />
                  <path d="M5 12l7-7 7 7" />
                </svg>
              } @else {
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14" />
                  <path d="M19 12l-7 7-7-7" />
                </svg>
              }
            </button>
          </div>
          <select
            [ngModel]="groupFilter()"
            (ngModelChange)="groupFilter.set($event); saveFiltersToUrl()"
            class="form-control w-auto"
          >
            <option value="">All Groups</option>
            @for (group of groups(); track group.id) {
              <option [value]="group.id">{{ group.name }}</option>
            }
          </select>
          <input
            type="text"
            placeholder="Search by name..."
            [ngModel]="searchFilter()"
            (ngModelChange)="searchFilter.set($event); saveFiltersToUrl()"
            class="form-control w-56"
          />
          <a [routerLink]="['/items/add']" class="btn btn-primary">Add Item</a>
        </div>
      </div>

      <div class="flex flex-col gap-2 mb-5">
        <div class="chip-group flex flex-wrap gap-1.5">
          <button
            type="button"
            (click)="statusFilter.set('all'); saveFiltersToUrl()"
            [class]="getFilterButtonClass('all')"
          >
            All
          </button>
          @for (status of itemStatuses; track status) {
            <button
              type="button"
              (click)="statusFilter.set(status); saveFiltersToUrl()"
              [class]="getFilterButtonClass(status)"
            >
              {{ itemStatusLabels[status] }}
            </button>
          }
        </div>
        <div class="chip-group flex flex-wrap gap-1.5">
          <button
            type="button"
            (click)="typeFilter.set('all'); saveFiltersToUrl()"
            [class]="getTypeFilterButtonClass('all')"
          >
            All
          </button>
          @for (type of itemTypes; track type) {
            <button
              type="button"
              (click)="typeFilter.set(type); saveFiltersToUrl()"
              [class]="getTypeFilterButtonClass(type)"
            >
              {{ itemTypeLabels[type] }}
            </button>
          }
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
        @for (item of filteredItems(); track item.id) {
          <app-item-card [item]="item" />
        } @empty {
          <p class="text-center text-light-font-muted dark:text-dark-font-muted p-8">
            No items found
          </p>
        }
      </div>
    </div>
  `,
})
export class ItemListComponent {
  private watchListService = inject(WatchListService);
  private groupService = inject(GroupService);
  private itemSortService = inject(ItemSortService);
  private providerSettings = inject(ProviderSettingsService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private queryParams = toSignal(this.route.queryParamMap, { requireSync: true });

  readonly groups = this.groupService.groups;
  readonly itemStatuses = ITEM_STATUSES;
  readonly itemStatusLabels = ITEM_STATUS_LABELS;
  readonly itemTypes = ITEM_TYPES;
  readonly itemTypeLabels = ITEM_TYPE_LABELS;

  readonly sortFields = SORT_FIELDS;
  readonly sortFieldLabels = SORT_FIELD_LABELS;
  readonly sortDirectionLabels = SORT_DIRECTION_LABELS;

  statusFilter = linkedSignal<FilterStatus>(() => {
    const param = this.queryParams().get('status');
    return ITEM_STATUSES.find((status) => status === param) ?? 'all';
  });
  typeFilter = linkedSignal<FilterType>(() => {
    const param = this.queryParams().get('type');
    return ITEM_TYPES.find((type) => type === param) ?? 'all';
  });
  searchFilter = linkedSignal(() => this.queryParams().get('q') ?? '');
  groupFilter = linkedSignal(() => {
    const param = this.queryParams().get('group');
    return this.groups().find((group) => group.id === param)?.id ?? '';
  });

  sortField = this.itemSortService.field;
  sortDirection = this.itemSortService.direction;

  allItems = this.watchListService.items;

  saveFiltersToUrl(): void {
    const status = this.statusFilter();
    const type = this.typeFilter();
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        status: status === 'all' ? null : status,
        type: type === 'all' ? null : type,
        group: this.groupFilter() || null,
        q: this.searchFilter() || null,
      },
      replaceUrl: true,
      scroll: 'manual',
    });
  }

  getFilterButtonClass(status: FilterStatus): string {
    return statusButtonClass(this.statusFilter() === status, status);
  }

  getTypeFilterButtonClass(type: FilterType): string {
    return typeButtonClass(this.typeFilter() === type, type);
  }

  setSortField(field: SortField): void {
    this.itemSortService.setField(field);
  }

  toggleSortDirection(): void {
    this.itemSortService.toggleDirection();
  }

  filteredItems = computed(() => {
    let items = this.allItems();
    const statusFilter = this.statusFilter();
    const typeFilter = this.typeFilter();
    const search = this.searchFilter().toLowerCase();
    const groupFilter = this.groupFilter();
    const sortField = this.sortField();
    const sortDirection = this.sortDirection();
    const adultMode = this.providerSettings.settings().adultDisplayMode;

    if (adultMode === 'hide') {
      items = items.filter((item) => !item.isAdult);
    }

    if (search) {
      items = items.filter((item) => item.title.toLowerCase().includes(search));
    }

    if (statusFilter !== 'all') {
      items = items.filter((item) => item.status === statusFilter);
    }

    if (typeFilter !== 'all') {
      items = items.filter((item) => item.type === typeFilter);
    }

    if (groupFilter) {
      items = items.filter((item) => item.groupId === groupFilter);
    }

    return sortItems(items, sortField, sortDirection);
  });
}
