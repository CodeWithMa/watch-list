import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, vi } from 'vitest';
import { createDefaultStorageData } from '../../domain/storage-schema';
import { CURRENT_SCHEMA_VERSION } from '../../models/storage.model';
import {
  ImportExportService,
  ImportReport,
  PosterCoverage,
} from '../../services/import-export.service';
import { StorageService } from '../../services/storage.service';
import { groupsOf } from '../../services/storage.test-utils';
import { DataManagementComponent } from './data-management.component';

const CLEAN_IMPORT: ImportReport = {
  durability: 'persistent',
  dropped: { groups: 0, items: 0 },
  repairedGroupReferences: 0,
};

function jsonFile(name = 'export.json', content = '{"a":1}') {
  return new File([content], name, { type: 'application/json' });
}

function selectFiles(component: DataManagementComponent, files: File[] | null, value = '') {
  const target = { files, value };
  component.onFileSelected({ target } as unknown as Event);
  return target;
}

describe('DataManagementComponent', () => {
  beforeEach(() => {
    vi.spyOn(window, 'focus').mockReturnValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function configure() {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ImportExportService,
          useValue: {
            exportData: vi.fn(),
            getRecoveryBackups: vi.fn().mockResolvedValue([]),
            exportRecoveryBackup: vi.fn().mockResolvedValue(undefined),
            importData: vi.fn().mockResolvedValue(CLEAN_IMPORT),
          },
        },
      ],
    });
  }

  it('identifies a completed import as session-only when storage is unavailable', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() });
    vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => {
      throw new Error('Unavailable');
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const storage = TestBed.inject(StorageService);
    await storage.initialize();
    const fixture = TestBed.createComponent(DataManagementComponent);
    const data = createDefaultStorageData();
    data.groups['ungrouped'].name = 'Imported in memory';
    const file = new File([], 'collection.json');
    Object.defineProperty(file, 'text', { value: async () => JSON.stringify(data) });
    fixture.componentInstance.pendingImportFile.set(file);

    await fixture.componentInstance.confirmImport();
    fixture.detectChanges();

    expect(groupsOf(storage)[0].name).toBe('Imported in memory');
    expect(fixture.nativeElement.textContent).toContain('only in this session');
    expect(fixture.nativeElement.textContent).toContain('lost on reload');
    expect(fixture.componentInstance.errorMessage()).toBeNull();
  });

  it('keeps a clear explanation visible when an import requires a newer app version', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: new IDBFactory(),
    });
    const storage = TestBed.inject(StorageService);
    await storage.initialize();
    const original = storage.getData();
    const fixture = TestBed.createComponent(DataManagementComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const file = new File([], 'newer-export.json');
    Object.defineProperty(file, 'text', {
      value: async () =>
        JSON.stringify({
          ...original,
          schemaVersion: CURRENT_SCHEMA_VERSION + 1,
          futureSettings: { layout: 'timeline' },
        }),
    });
    const root = fixture.nativeElement as HTMLElement;
    const input = root.querySelector<HTMLInputElement>('input[type="file"]')!;
    const invalid = new File([], 'invalid.json');
    Object.defineProperty(invalid, 'text', { value: async () => 'not JSON' });
    Object.defineProperty(input, 'files', { value: [invalid], configurable: true });
    input.dispatchEvent(new Event('change'));
    vi.useFakeTimers();
    await fixture.componentInstance.confirmImport();
    expect(fixture.componentInstance.errorMessage()).toContain('Invalid JSON file');
    vi.advanceTimersByTime(1000);
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));

    await fixture.componentInstance.confirmImport();
    fixture.detectChanges();

    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Import failed:');
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'newer version of Watch List',
    );
    expect(root.textContent).toContain('No data was changed.');
    expect(storage.getData()).toEqual(original);
    vi.advanceTimersByTime(5001);
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'newer version of Watch List',
    );
    expect(fixture.componentInstance.successMessage()).toBeNull();
    expect(fixture.componentInstance.importInProgress()).toBe(false);
  });

  it('shows recovery backup export feedback on success', async () => {
    configure();
    const exportService = TestBed.inject(ImportExportService);
    const fixture = TestBed.createComponent(DataManagementComponent);

    await fixture.componentInstance.exportRecoveryBackup('watch-list-data-backup-123');

    expect(exportService.exportRecoveryBackup).toHaveBeenCalledWith('watch-list-data-backup-123');
    expect(fixture.componentInstance.successMessage()).toBe(
      'Recovery backup exported successfully',
    );
    expect(fixture.componentInstance.errorMessage()).toBeNull();
  });

  it('shows recovery backup export feedback on failure', async () => {
    configure();
    const exportService = TestBed.inject(ImportExportService);
    vi.spyOn(exportService, 'exportRecoveryBackup').mockRejectedValue(
      new Error('No recovery backup'),
    );
    const fixture = TestBed.createComponent(DataManagementComponent);

    await fixture.componentInstance.exportRecoveryBackup('watch-list-data-backup-123');

    expect(exportService.exportRecoveryBackup).toHaveBeenCalledWith('watch-list-data-backup-123');
    expect(fixture.componentInstance.errorMessage()).toBe('No recovery backup');
    expect(fixture.componentInstance.successMessage()).toBeNull();
  });

  it('hides recovery backups section when no backups exist', async () => {
    configure();
    const fixture = TestBed.createComponent(DataManagementComponent);

    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).not.toContain('Recovery Backups');
  });

  it('shows recovery backups section when backups exist', async () => {
    configure();
    const exportService = TestBed.inject(ImportExportService);
    vi.spyOn(exportService, 'getRecoveryBackups').mockResolvedValue([
      { key: 'watch-list-data-backup-1234567890', timestamp: new Date('2026-01-15T10:30:00.000Z') },
      { key: 'watch-list-data-backup-1234567800', timestamp: new Date('2026-01-14T09:00:00.000Z') },
    ]);
    const fixture = TestBed.createComponent(DataManagementComponent);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Recovery Backups');
    expect(fixture.nativeElement.textContent).toContain('Download');
  });

  it('shows success feedback when exporting data', async () => {
    vi.useFakeTimers();
    configure();
    let resolveExport!: (report: PosterCoverage) => void;
    const exportService = TestBed.inject(ImportExportService);
    vi.spyOn(exportService, 'exportData').mockReturnValue(
      new Promise<PosterCoverage>((resolve) => {
        resolveExport = resolve;
      }),
    );
    const fixture = TestBed.createComponent(DataManagementComponent);

    const exporting = fixture.componentInstance.exportData();

    expect(fixture.componentInstance.successMessage()).toBeNull();
    resolveExport({ included: 1, omittedIds: [], unavailable: false });
    await exporting;

    expect(fixture.componentInstance.successMessage()).toBe('Data exported successfully');
    expect(fixture.componentInstance.errorMessage()).toBeNull();
  });

  it('keeps incomplete poster export and recovery import feedback explicit', async () => {
    configure();
    const service = TestBed.inject(ImportExportService);
    const posters = { included: 0, omittedIds: ['missing'], unavailable: true };
    vi.spyOn(service, 'exportData').mockResolvedValue(posters);
    vi.spyOn(service, 'importData').mockResolvedValue({ ...CLEAN_IMPORT, posters });
    const fixture = TestBed.createComponent(DataManagementComponent);
    await fixture.componentInstance.exportData();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('not a complete poster backup');
    expect(fixture.nativeElement.textContent).toContain('1 unavailable poster(s) omitted');
    expect(fixture.nativeElement.textContent).not.toContain('Data exported successfully');
    fixture.componentInstance.pendingImportFile.set(new File([], 'recovery.json'));
    await fixture.componentInstance.confirmImport();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('0 poster image(s) included');
    expect(fixture.nativeElement.textContent).toContain('1 unavailable poster(s) omitted');
  });

  it('identifies poster cleanup skipped during metadata-only recovery', async () => {
    configure();
    vi.spyOn(TestBed.inject(ImportExportService), 'importData').mockResolvedValue({
      ...CLEAN_IMPORT,
      posterCleanupSkipped: true,
    });
    const fixture = TestBed.createComponent(DataManagementComponent);
    fixture.componentInstance.pendingImportFile.set(new File([], 'recovery.json'));

    await fixture.componentInstance.confirmImport();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Poster cleanup was unavailable');
    expect(fixture.nativeElement.textContent).toContain('excluded from exports');
  });

  it('shows an error when exporting data fails', () => {
    vi.useFakeTimers();
    configure();
    const exportService = TestBed.inject(ImportExportService);
    vi.spyOn(exportService, 'exportData').mockImplementation(() => {
      throw new Error('Disk full');
    });
    const fixture = TestBed.createComponent(DataManagementComponent);

    fixture.componentInstance.exportData();

    expect(fixture.componentInstance.errorMessage()).toBe('Failed to export data');
  });

  it('does nothing when no file is selected', () => {
    configure();
    const exportService = TestBed.inject(ImportExportService);
    const fixture = TestBed.createComponent(DataManagementComponent);
    selectFiles(fixture.componentInstance, null);

    expect(exportService.importData).not.toHaveBeenCalled();
  });

  it('opens the file picker exactly once from a keyboard-focusable Import Data button', () => {
    configure();
    const fixture = TestBed.createComponent(DataManagementComponent);
    fixture.detectChanges();

    const button = [...fixture.nativeElement.querySelectorAll('button')].find(
      (candidate: HTMLButtonElement) => candidate.textContent?.trim() === 'Import Data',
    ) as HTMLButtonElement | undefined;
    expect(button?.tagName).toBe('BUTTON');
    expect(button?.getAttribute('type')).toBe('button');
    expect(
      fixture.nativeElement.querySelector('label input[type="file"][accept=".json"]'),
    ).toBeNull();

    const input = fixture.nativeElement.querySelector(
      'input[type="file"][accept=".json"]',
    ) as HTMLInputElement;
    const clickSpy = vi.spyOn(input, 'click').mockReturnValue(undefined);
    button?.click();

    expect(clickSpy).toHaveBeenCalledOnce();
  });

  it('requests window focus and stages the selected import from the file input', async () => {
    configure();
    const fixture = TestBed.createComponent(DataManagementComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const input = root.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(['{}'], 'export.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();

    expect(window.focus).toHaveBeenCalledOnce();
    expect(root.textContent).toContain('Import "export.json"?');
    expect(TestBed.inject(ImportExportService).importData).not.toHaveBeenCalled();
  });

  it.each(['change', 'cancel'])(
    'requests window focus on %s with no file without staging or importing data',
    async (event) => {
      configure();
      const fixture = TestBed.createComponent(DataManagementComponent);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const input = root.querySelector<HTMLInputElement>('input[type="file"]')!;
      input.dispatchEvent(new Event(event, { bubbles: true }));
      await fixture.whenStable();

      expect(window.focus).toHaveBeenCalledOnce();
      expect(root.textContent).not.toContain('Confirm Import');
      expect(TestBed.inject(ImportExportService).importData).not.toHaveBeenCalled();
    },
  );

  it('runs only one import when confirm is triggered twice while in progress', async () => {
    configure();
    const exportService = TestBed.inject(ImportExportService);
    let resolveImport!: (value: ImportReport) => void;
    vi.mocked(exportService.importData).mockReturnValue(
      new Promise<ImportReport>((resolve) => {
        resolveImport = resolve;
      }),
    );
    const fixture = TestBed.createComponent(DataManagementComponent);
    selectFiles(fixture.componentInstance, [jsonFile()]);
    const first = fixture.componentInstance.confirmImport();
    expect(fixture.componentInstance.importInProgress()).toBe(true);
    fixture.detectChanges();

    const confirmButton = [...fixture.nativeElement.querySelectorAll('button')].find(
      (candidate: HTMLButtonElement) => candidate.textContent?.trim() === 'Confirm Import',
    ) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(true);

    await fixture.componentInstance.confirmImport();
    resolveImport(CLEAN_IMPORT);
    await first;

    expect(exportService.importData).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.importInProgress()).toBe(false);
    expect(fixture.componentInstance.pendingImportFile()).toBeNull();
  });

  it('keeps a file selected during an import pending after the import finishes', async () => {
    configure();
    const exportService = TestBed.inject(ImportExportService);
    let resolveFirst!: (value: ImportReport) => void;
    vi.mocked(exportService.importData)
      .mockReturnValueOnce(
        new Promise<ImportReport>((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockResolvedValue(CLEAN_IMPORT);
    const fixture = TestBed.createComponent(DataManagementComponent);
    selectFiles(fixture.componentInstance, [jsonFile('a.json', '{}')]);
    const first = fixture.componentInstance.confirmImport();
    expect(fixture.componentInstance.importInProgress()).toBe(true);
    fixture.detectChanges();

    const buttons = [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    const byText = (text: string) => buttons.find((button) => button.textContent?.trim() === text);
    expect(byText('Import Data')?.disabled).toBe(true);
    expect(byText('Cancel')?.disabled).toBe(true);

    selectFiles(fixture.componentInstance, [jsonFile('b.json', '{}')]);
    await fixture.componentInstance.confirmImport();
    expect(exportService.importData).toHaveBeenCalledOnce();

    resolveFirst(CLEAN_IMPORT);
    await first;

    expect(fixture.componentInstance.importInProgress()).toBe(false);
    expect(fixture.componentInstance.pendingImportFile()?.name).toBe('b.json');

    await fixture.componentInstance.confirmImport();

    expect(exportService.importData).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.pendingImportFile()).toBeNull();
  });

  it('stages the import on file select and imports only after confirmation', async () => {
    configure();
    const exportService = TestBed.inject(ImportExportService);
    const fixture = TestBed.createComponent(DataManagementComponent);
    const target = selectFiles(fixture.componentInstance, [jsonFile()], 'previous-file.json');

    expect(exportService.importData).not.toHaveBeenCalled();
    expect(fixture.componentInstance.pendingImportFile()?.name).toBe('export.json');
    expect(target.value).toBe('');

    await fixture.componentInstance.confirmImport();

    expect(exportService.importData).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.pendingImportFile()).toBeNull();
    expect(fixture.componentInstance.successMessage()).toBe('Data imported successfully');
  });

  it('aborts the import when the user cancels the inline confirmation', async () => {
    configure();
    const exportService = TestBed.inject(ImportExportService);
    const fixture = TestBed.createComponent(DataManagementComponent);
    const target = selectFiles(fixture.componentInstance, [jsonFile()], 'previous-file.json');
    fixture.componentInstance.cancelImport();
    await fixture.componentInstance.confirmImport();

    expect(exportService.importData).not.toHaveBeenCalled();
    expect(fixture.componentInstance.pendingImportFile()).toBeNull();
    expect(target.value).toBe('');
  });

  it('shows success feedback after a confirmed import', async () => {
    configure();
    const exportService = TestBed.inject(ImportExportService);
    const fixture = TestBed.createComponent(DataManagementComponent);
    selectFiles(fixture.componentInstance, [jsonFile()]);
    await fixture.componentInstance.confirmImport();

    expect(exportService.importData).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.successMessage()).toBe('Data imported successfully');
    expect(fixture.componentInstance.errorMessage()).toBeNull();
  });

  it('reports omitted records instead of a plain success message', async () => {
    configure();
    const exportService = TestBed.inject(ImportExportService);
    vi.mocked(exportService.importData).mockResolvedValue({
      durability: 'persistent',
      dropped: { groups: 1, items: 2 },
      repairedGroupReferences: 0,
    });
    const fixture = TestBed.createComponent(DataManagementComponent);
    selectFiles(fixture.componentInstance, [jsonFile()]);
    await fixture.componentInstance.confirmImport();

    expect(fixture.componentInstance.successMessage()).toBe(
      'Import completed with 3 invalid record(s) omitted.',
    );
    expect(fixture.componentInstance.errorMessage()).toBeNull();
  });

  it.each([false, true])(
    'reports repaired references in a real import (also omitted: %s)',
    async (omit) => {
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        value: new IDBFactory(),
      });
      const storage = TestBed.inject(StorageService);
      await storage.initialize();
      const fixture = TestBed.createComponent(DataManagementComponent);
      fixture.detectChanges();
      const movie = {
        id: 'movie',
        title: 'Movie',
        type: 'movie',
        status: 'completed',
        isAdult: false,
        groupId: 'missing',
        createdAt: '2026-01-01',
        watchHistory: [],
      };
      const payload = {
        ...createDefaultStorageData(),
        items: { movie, ...(omit ? { bad: { ...movie, id: 'bad', title: ' ' } } : {}) },
      };
      const file = new File([], 'recovery.json');
      Object.defineProperty(file, 'text', { value: async () => JSON.stringify(payload) });
      selectFiles(fixture.componentInstance, [file]);
      await fixture.componentInstance.confirmImport();
      fixture.detectChanges();

      const expected = omit
        ? 'Import completed with 1 invalid record(s) omitted and 1 missing group reference(s) repaired to Ungrouped.'
        : 'Import completed with 1 missing group reference(s) repaired to Ungrouped.';
      expect(fixture.componentInstance.successMessage()).toBe(expected);
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(expected);
      expect(storage.getData().items['movie'].groupId).toBe('ungrouped');
      expect(Object.keys(storage.getData().items)).toEqual(['movie']);
    },
  );

  it('shows an error message when a confirmed import fails', async () => {
    configure();
    const exportService = TestBed.inject(ImportExportService);
    vi.spyOn(exportService, 'importData').mockRejectedValue(new Error('Invalid JSON file'));
    const fixture = TestBed.createComponent(DataManagementComponent);
    selectFiles(fixture.componentInstance, [jsonFile('export.json', 'not json')]);
    await fixture.componentInstance.confirmImport();

    expect(fixture.componentInstance.errorMessage()).toBe('Import failed: Invalid JSON file');
    expect(fixture.componentInstance.successMessage()).toBeNull();
  });

  it('keeps a repeated import failure visible for five seconds after the latest failure', async () => {
    vi.useFakeTimers();
    configure();
    vi.mocked(TestBed.inject(ImportExportService).importData).mockRejectedValue(
      new Error('Invalid JSON file'),
    );
    const component = TestBed.createComponent(DataManagementComponent).componentInstance;
    const file = new File(['invalid'], 'invalid.json');

    component.pendingImportFile.set(file);
    await component.confirmImport();
    vi.advanceTimersByTime(4000);
    component.pendingImportFile.set(file);
    await component.confirmImport();
    vi.advanceTimersByTime(1000);

    expect(component.errorMessage()).toBe('Import failed: Invalid JSON file');
    vi.advanceTimersByTime(3999);
    expect(component.errorMessage()).toBe('Import failed: Invalid JSON file');
    vi.advanceTimersByTime(1);
    expect(component.errorMessage()).toBeNull();
  });

  it('keeps an import message for its full three seconds after an earlier export', async () => {
    vi.useFakeTimers();
    configure();
    vi.mocked(TestBed.inject(ImportExportService).exportData).mockResolvedValue({
      included: 0,
      omittedIds: [],
      unavailable: false,
    });
    const component = TestBed.createComponent(DataManagementComponent).componentInstance;

    await component.exportData();
    vi.advanceTimersByTime(2000);
    component.pendingImportFile.set(jsonFile());
    await component.confirmImport();
    vi.advanceTimersByTime(2999);

    expect(component.successMessage()).toBe('Data imported successfully');
    vi.advanceTimersByTime(1);
    expect(component.successMessage()).toBeNull();
  });

  it('keeps an incomplete export message visible after an earlier success', async () => {
    vi.useFakeTimers();
    configure();
    vi.mocked(TestBed.inject(ImportExportService).exportData)
      .mockResolvedValueOnce({ included: 0, omittedIds: [], unavailable: false })
      .mockResolvedValueOnce({ included: 0, omittedIds: ['missing'], unavailable: false });
    const component = TestBed.createComponent(DataManagementComponent).componentInstance;

    await component.exportData();
    await component.exportData();
    vi.advanceTimersByTime(10_000);

    expect(component.successMessage()).toContain('not a complete poster backup');
  });

  it('clears recovery backups when loading them fails', async () => {
    configure();
    const exportService = TestBed.inject(ImportExportService);
    vi.spyOn(exportService, 'getRecoveryBackups').mockRejectedValue(new Error('Storage busy'));
    const fixture = TestBed.createComponent(DataManagementComponent);
    fixture.componentInstance.recoveryBackups.set([{ key: 'backup1', timestamp: new Date() }]);

    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.recoveryBackups()).toEqual([]);
    expect(fixture.componentInstance.errorMessage()).toBeNull();
  });
});
