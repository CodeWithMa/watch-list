import { Component, DOCUMENT, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { EMPTY, filter, map } from 'rxjs';
import { ThemeSwitcherComponent } from './components/theme-switcher/theme-switcher.component';
import { WatchActionNoticeComponent } from './components/watch-action-notice/watch-action-notice.component';
import { StorageService } from './services/storage.service';
import { BrowserSettingsStorage } from './services/browser-settings-storage.service';
import { ImageStorageService } from './services/image-storage.service';
import {
  ImportExportService,
  UnsupportedRecoveryFormatError,
} from './services/import-export.service';

const NAV_LINKS = [
  {
    path: '/',
    label: 'Home',
    icon: 'M3 9.5 12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  },
  { path: '/items', label: 'Items', icon: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01' },
  { path: '/history', label: 'History', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM12 7v5l3 2' },
  { path: '/stats', label: 'Stats', icon: 'M18 20V10M12 20V4M6 20v-6' },
  {
    path: '/groups',
    label: 'Groups',
    icon: 'M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  },
  {
    path: '/settings',
    label: 'Settings',
    icon: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4',
  },
];

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    ThemeSwitcherComponent,
    WatchActionNoticeComponent,
  ],
  templateUrl: './app.html',
  styles: [':host { display: block; min-height: 100vh; }'],
})
export class App {
  private readonly storageService = inject(StorageService);
  private readonly importExportService = inject(ImportExportService);
  private readonly document = inject(DOCUMENT);
  private readonly updates = inject(SwUpdate, { optional: true });
  private readonly router = inject(Router);
  protected readonly navLinks = NAV_LINKS;
  protected readonly section = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => sectionLabel(this.router.url)),
    ),
    { initialValue: sectionLabel(this.router.url) },
  );
  protected readonly saveError = this.storageService.getSaveErrorSignal();
  protected readonly inMemorySession = this.storageService.getInMemorySessionSignal();
  protected readonly settingsUnavailable = inject(BrowserSettingsStorage).unavailable;
  protected readonly postersUnavailable = inject(ImageStorageService).unavailablePosters;
  protected readonly compatibilityError = this.storageService.getCompatibilityErrorSignal();
  protected readonly databaseError = this.storageService.getDatabaseErrorSignal();
  protected readonly storageLoading = this.storageService.getLoadingSignal();
  protected readonly downloadError = signal<string | null>(null);
  protected readonly updateReady = toSignal(
    (this.updates?.isEnabled ? this.updates.versionUpdates : EMPTY).pipe(
      filter((event) => event.type === 'VERSION_READY'),
      map(() => true),
    ),
    { initialValue: false },
  );

  protected reload() {
    this.document.location.reload();
  }

  protected retryStorage() {
    void this.storageService.initialize();
  }

  protected downloadOriginal() {
    this.downloadError.set(null);
    try {
      this.importExportService.exportUnsupportedData();
    } catch (error) {
      this.downloadError.set(
        error instanceof UnsupportedRecoveryFormatError
          ? error.message
          : 'Could not download the original document. Please try again.',
      );
    }
  }
}

function sectionLabel(url: string) {
  const path = '/' + (url.split(/[/?#]/)[1] ?? '');
  return NAV_LINKS.find((link) => link.path === path)?.label ?? null;
}
