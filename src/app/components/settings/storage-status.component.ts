import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject } from '@angular/core';
import { PersistentStorageService } from '../../services/persistent-storage.service';
import { StorageService } from '../../services/storage.service';

const BYTES_PER_MB = 1_000_000;

@Component({
  selector: 'app-storage-status',
  imports: [DecimalPipe],
  template: `
    <div class="px-4 py-3 text-sm text-light-font-secondary dark:text-dark-font-secondary">
      <p class="m-0">
        @let size = megabytes();
        @if (size === undefined) {
          It is not known how much space Watch List uses on this device.
        } @else if (size < 1) {
          Watch List uses less than 1 MB on this device.
        } @else {
          Watch List uses about {{ size | number: '1.0-0' }} MB on this device.
        }
      </p>
      <p class="mt-1.5 mb-0">
        @if (inMemorySession()) {
          Your changes are only kept in memory and will be lost on reload. Export them before you
          reload.
        } @else {
          @switch (protection()) {
            @case ('protected') {
              Your data is protected from automatic deletion when disk space runs low.
            }
            @case ('not-protected') {
              Your data is not protected from automatic deletion when disk space runs low.
            }
            @case ('unknown') {
              It is not known whether your data is protected from automatic deletion when disk space
              runs low.
            }
          }
        }
      </p>
      <p class="mt-1.5 mb-0">
        Protection does not replace an export. Clearing the site data or app data still deletes
        everything.
      </p>
    </div>
  `,
})
export class StorageStatusComponent implements OnInit {
  private readonly persistentStorage = inject(PersistentStorageService);
  readonly inMemorySession = inject(StorageService).getInMemorySessionSignal();
  readonly protection = this.persistentStorage.protection;
  readonly megabytes = computed(() => {
    const usage = this.persistentStorage.usage();
    return usage === undefined ? undefined : usage / BYTES_PER_MB;
  });

  ngOnInit() {
    void this.persistentStorage.refresh();
  }
}
