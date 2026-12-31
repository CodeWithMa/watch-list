import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FilePickerFocusDirective } from '../../directives/file-picker-focus.directive';
import { UnsupportedSchemaVersionError } from '../../domain/storage-schema';
import { ImportExportService, ImportReport } from '../../services/import-export.service';
import { StorageService } from '../../services/storage.service';
import { CollectionConflictError } from '../../services/collection-store.service';
import { PersistentStorageService } from '../../services/persistent-storage.service';
import { ConflictRecoveryComponent } from '../conflict-recovery/conflict-recovery.component';
import { StorageStatusComponent } from './storage-status.component';

@Component({
  selector: 'app-data-management',
  imports: [DatePipe, FilePickerFocusDirective, ConflictRecoveryComponent, StorageStatusComponent],
  template: `
    <h2 class="settings-heading">Data Management</h2>
    <div class="settings-card">
      <app-conflict-recovery
        class="block px-4 empty:hidden"
        [disabled]="importInProgress()"
        (recovered)="errorMessage.set(null)"
      />
      <div class="settings-row">
        <p class="m-0 text-sm text-light-font-secondary dark:text-dark-font-secondary">
          Download your current watch list and available poster images as a JSON file. Unavailable
          posters are listed in the export; metadata can be recovered even without images.
        </p>
        <button
          (click)="exportData()"
          class="h-8 px-3 shrink-0 rounded-md cursor-pointer text-sm font-medium border border-light-border dark:border-dark-border text-light-font dark:text-dark-font hover:bg-light-hover dark:hover:bg-dark-hover"
        >
          Export Data
        </button>
      </div>
      <app-storage-status class="block" />
      <div class="px-4 py-3">
        <div class="flex items-center justify-between gap-6">
          <p class="m-0 text-sm text-light-font-secondary dark:text-dark-font-secondary">
            Replace all data with imported JSON file
          </p>
          <button
            type="button"
            (click)="fileInput.click()"
            [disabled]="importInProgress()"
            class="h-8 px-3 shrink-0 rounded-md cursor-pointer text-sm font-medium border border-light-border dark:border-dark-border text-light-font dark:text-dark-font hover:bg-light-hover dark:hover:bg-dark-hover disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Import Data
          </button>
          <input
            type="file"
            appFilePickerFocus
            #fileInput
            (change)="onFileSelected($event)"
            accept=".json"
            class="hidden"
            aria-label="Choose JSON file to import"
          />
        </div>
        @if (pendingImportFile(); as pendingFile) {
          <div
            role="alert"
            class="mt-3 p-3 rounded-md border border-error-border-light dark:border-error-border-dark bg-error-bg-light dark:bg-error-bg-dark"
          >
            <p class="mt-0 mb-3 text-sm text-light-font dark:text-dark-font">
              Import "{{ pendingFile.name }}"? This will replace all existing data.
            </p>
            <div class="flex flex-wrap gap-2">
              <button
                (click)="confirmImport()"
                [disabled]="importInProgress() || refreshing()"
                class="h-8 px-3 border-none rounded-md cursor-pointer text-sm font-medium bg-accent-danger text-white hover:bg-accent-danger-hover disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Confirm Import
              </button>
              <button
                (click)="cancelImport()"
                [disabled]="importInProgress()"
                class="h-8 px-3 rounded-md cursor-pointer text-sm font-medium border border-light-border dark:border-dark-border text-light-font dark:text-dark-font hover:bg-light-hover dark:hover:bg-dark-hover disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
            </div>
          </div>
        }
      </div>
    </div>

    @if (errorMessage()) {
      <div
        role="alert"
        class="mt-4 bg-error-bg-light dark:bg-error-bg-dark text-error-text-light dark:text-error-text-dark px-4 py-3 text-sm rounded-lg border border-error-border-light dark:border-error-border-dark"
      >
        {{ errorMessage() }}
      </div>
    }

    @if (successMessage()) {
      <div
        class="mt-4 bg-success-bg-light dark:bg-success-bg-dark text-success-text-light dark:text-success-text-dark px-4 py-3 text-sm rounded-lg border border-success-border-light dark:border-success-border-dark"
      >
        {{ successMessage() }}
      </div>
    }

    @if (recoveryBackups().length > 0) {
      <h2 class="settings-heading">Recovery Backups</h2>
      <div class="settings-card">
        @for (backup of recoveryBackups(); track backup.key) {
          <div class="settings-row">
            <div class="text-light-font dark:text-dark-font">
              {{ backup.timestamp | date: 'medium' }}
            </div>
            <button
              (click)="exportRecoveryBackup(backup.key)"
              class="h-8 px-3 shrink-0 rounded-md cursor-pointer text-sm font-medium border border-light-border dark:border-dark-border text-light-font dark:text-dark-font hover:bg-light-hover dark:hover:bg-dark-hover"
            >
              Download
            </button>
          </div>
        }
      </div>
    }
  `,
})
export class DataManagementComponent implements OnInit, OnDestroy {
  private readonly importExport = inject(ImportExportService);
  private readonly persistentStorage = inject(PersistentStorageService);
  readonly refreshing = inject(StorageService).getRefreshingSignal();
  private errorTimeout: ReturnType<typeof setTimeout> | undefined;
  private successTimeout: ReturnType<typeof setTimeout> | undefined;

  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly recoveryBackups = signal<{ key: string; timestamp: Date }[]>([]);
  readonly pendingImportFile = signal<File | null>(null);
  readonly importInProgress = signal(false);

  ngOnInit(): void {
    this.loadRecoveryBackups();
  }

  ngOnDestroy() {
    clearTimeout(this.errorTimeout);
    clearTimeout(this.successTimeout);
  }

  async exportData(): Promise<void> {
    this.setError(null);
    this.setSuccess(null);
    try {
      const posters = await this.importExport.exportData();
      if (posters.unavailable || posters.omittedIds.length) {
        this.setSuccess(
          `Metadata exported with ${posters.included} poster image(s) included; ${posters.omittedIds.length} unavailable poster(s) omitted. This is not a complete poster backup.${posters.unavailable ? ' Poster storage could not be read.' : ''}`,
          true,
        );
        return;
      }
      this.setSuccess('Data exported successfully');
    } catch {
      this.setError('Failed to export data');
    }
  }

  async exportRecoveryBackup(key: string): Promise<void> {
    this.setError(null);
    this.setSuccess(null);

    try {
      await this.importExport.exportRecoveryBackup(key);
      this.setSuccess('Recovery backup exported successfully');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to export recovery backup';
      this.setError(message);
    }
  }

  private async loadRecoveryBackups(): Promise<void> {
    try {
      const backups = await this.importExport.getRecoveryBackups();
      this.recoveryBackups.set(backups);
    } catch {
      this.recoveryBackups.set([]);
    }
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    this.setError(null);
    this.setSuccess(null);
    this.pendingImportFile.set(file);
    input.value = '';
  }

  cancelImport(): void {
    this.pendingImportFile.set(null);
  }

  async confirmImport(): Promise<void> {
    const file = this.pendingImportFile();
    if (!file || this.importInProgress() || this.refreshing()) {
      return;
    }

    this.setError(null);
    this.setSuccess(null);
    this.importInProgress.set(true);
    let retainFile = false;

    try {
      const report = await this.importExport.importData(file);
      this.setSuccess(describeImportResult(report));
      void this.persistentStorage.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to import data';
      retainFile = error instanceof CollectionConflictError;
      this.setError(
        `Import failed: ${message}`,
        retainFile || error instanceof UnsupportedSchemaVersionError,
      );
    } finally {
      if (!retainFile) this.clearPendingImportIfStill(file);
      this.importInProgress.set(false);
    }
  }

  private clearPendingImportIfStill(file: File) {
    if (this.pendingImportFile() === file) this.pendingImportFile.set(null);
  }

  private setSuccess(message: string | null, persistent = false) {
    clearTimeout(this.successTimeout);
    this.successMessage.set(message);
    if (message && !persistent) {
      this.successTimeout = setTimeout(() => this.successMessage.set(null), 3000);
    }
  }

  private setError(message: string | null, persistent = false) {
    clearTimeout(this.errorTimeout);
    this.errorTimeout = undefined;
    this.errorMessage.set(message);
    if (message && !persistent) {
      this.errorTimeout = setTimeout(() => this.errorMessage.set(null), 5000);
    }
  }
}

function describeImportResult({
  dropped,
  repairedGroupReferences,
  durability,
  posters,
  posterCleanupSkipped,
}: ImportReport): string {
  const session =
    (posters
      ? ` ${posters.included} poster image(s) included; ${posters.omittedIds.length} unavailable poster(s) omitted.`
      : '') +
    (durability === 'session-only'
      ? ' Data is kept only in this session and will be lost on reload.'
      : '') +
    (posterCleanupSkipped
      ? ' Poster cleanup was unavailable; unreferenced local files may remain and are excluded from exports.'
      : '');
  const total = dropped.groups + dropped.items;
  if (total === 0 && repairedGroupReferences === 0) {
    return `Data imported successfully${session}`;
  }
  const details = [];
  if (total > 0) details.push(`${total} invalid record(s) omitted`);
  if (repairedGroupReferences > 0) {
    details.push(`${repairedGroupReferences} missing group reference(s) repaired to Ungrouped`);
  }
  return `Import completed with ${details.join(' and ')}.${session}`;
}
