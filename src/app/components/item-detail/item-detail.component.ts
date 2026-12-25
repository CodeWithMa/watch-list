import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { WatchListService } from '../../services/watch-list.service';
import { GroupService } from '../../services/group.service';
import { ItemFormComponent } from '../item-form/item-form.component';
import {
  buildItemEditInput,
  createDefaultItemFormValue,
  createItemFormValue,
  ItemFormValue,
} from '../../domain/item-form';
import { itemMutationFailure } from '../item-mutation-feedback';
import { MutationFeedback } from '../mutation-feedback';
import { ConflictRecoveryComponent } from '../conflict-recovery/conflict-recovery.component';

@Component({
  selector: 'app-item-detail',
  imports: [ItemFormComponent, RouterLink, ConflictRecoveryComponent],
  template: `
    <div>
      <app-conflict-recovery
        [disabled]="mutation.busy()"
        (recovered)="mutation.error.set(null); confirmDelete.set(false)"
      />
      @if (itemSnapshot()) {
        <div>
          <div class="flex justify-between items-center mb-5">
            <h2 class="page-title">Edit Item</h2>
            <div class="flex gap-2">
              @if (!confirmDelete()) {
                <button
                  type="button"
                  [disabled]="mutation.busy()"
                  (click)="confirmDelete.set(true)"
                  class="btn text-accent-danger"
                >
                  Delete
                </button>
              } @else {
                <button
                  type="button"
                  [disabled]="mutation.busy()"
                  (click)="deleteItem()"
                  class="btn btn-danger animate-pulse"
                >
                  Confirm Delete?
                </button>
                <button
                  type="button"
                  [disabled]="mutation.busy()"
                  (click)="cancelDelete()"
                  class="btn"
                >
                  Cancel
                </button>
              }
            </div>
          </div>
          @if (confirmDelete() && watchCount()) {
            <div class="flex flex-wrap items-center gap-2 mb-5 text-sm">
              <p class="m-0">
                This also erases {{ watchCount() }}
                {{ watchCount() === 1 ? 'watch entry' : 'watch entries' }}.
                @if (canDrop()) {
                  Dropped keeps the history.
                }
              </p>
              @if (canDrop()) {
                <button
                  type="button"
                  [disabled]="mutation.busy()"
                  (click)="markDropped()"
                  class="btn"
                >
                  Mark as dropped
                </button>
              }
            </div>
          }
          @if (!itemExists()) {
            <p role="alert" class="text-accent-danger">
              This item was deleted while you were editing. Your draft cannot be saved.
              <a [routerLink]="['/items']">Back to Items</a>
            </p>
          }
          <app-item-form
            [groups]="groups()"
            [initialValue]="formValue()"
            submitLabel="Save Changes"
            [busy]="mutation.busy()"
            [error]="mutation.error()"
            [showDirtyState]="true"
            [resetOnCancel]="true"
            [disableSubmitWhenPristine]="true"
            (submitted)="saveChanges($event)"
          />
        </div>
      } @else {
        <div class="text-center px-8 py-16">
          <h2 class="section-title">Item not found</h2>
          <a [routerLink]="['/items']">Back to Items</a>
        </div>
      }
    </div>
  `,
})
export class ItemDetailComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private watchListService = inject(WatchListService);
  private groupService = inject(GroupService);

  readonly groups = this.groupService.groups;
  readonly mutation = new MutationFeedback(itemMutationFailure);

  readonly itemSnapshot = toSignal(
    this.route.paramMap.pipe(
      map((params) => {
        const id = params.get('id');
        return id ? (this.watchListService.getItemById(id) ?? null) : null;
      }),
    ),
    { initialValue: null },
  );
  private readonly liveItem = computed(() =>
    this.watchListService.items().find((item) => item.id === this.itemSnapshot()?.id),
  );
  readonly itemExists = computed(() => this.liveItem() !== undefined);
  readonly watchCount = computed(() => this.liveItem()?.watchHistory.length ?? 0);
  readonly canDrop = computed(() => {
    const status = this.liveItem()?.status;
    return status === 'not-started' || status === 'in-progress' || status === 'paused';
  });
  readonly formValue = computed(() => {
    const currentItem = this.itemSnapshot();
    return currentItem ? createItemFormValue(currentItem) : createDefaultItemFormValue();
  });
  confirmDelete = signal(false);

  async saveChanges(formValue: ItemFormValue): Promise<void> {
    const currentItem = this.itemSnapshot();
    if (!currentItem) return;

    const result = await this.mutation.run(
      () =>
        this.watchListService.updateItem(
          currentItem.id,
          buildItemEditInput(this.formValue(), formValue),
        ),
      'Unable to save this item.',
    );
    if (result) {
      this.router.navigate(['/items']);
    }
  }

  cancelDelete(): void {
    if (this.mutation.busy()) return;
    this.confirmDelete.set(false);
  }

  async deleteItem(): Promise<void> {
    const currentItem = this.itemSnapshot();
    if (!currentItem) return;
    const result = await this.mutation.run(
      () => this.watchListService.deleteItem(currentItem.id),
      'Unable to delete this item.',
    );
    if (result) this.router.navigate(['/items']);
  }

  async markDropped(): Promise<void> {
    const currentItem = this.itemSnapshot();
    if (!currentItem) return;
    const result = await this.mutation.run(
      () => this.watchListService.changeStatus(currentItem.id, 'dropped'),
      'Unable to mark this item as dropped.',
    );
    if (result) this.router.navigate(['/items']);
  }
}
