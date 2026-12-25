import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { vi } from 'vitest';
import { createDefaultStorageData } from '../../domain/storage-schema';
import { StorageService } from '../../services/storage.service';
import { SettingsComponent } from './settings.component';

describe('SettingsComponent', () => {
  beforeEach(async () => {
    localStorage.clear();
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() });
    await TestBed.inject(StorageService).initialize();
  });

  afterEach(() => localStorage.clear());

  it('places About section at the bottom of the page', () => {
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text.lastIndexOf('About')).toBeGreaterThan(text.lastIndexOf('Data Management'));
  });

  it('shows imported provider preferences right after the import', async () => {
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const isChecked = (selector: string) => root.querySelector<HTMLInputElement>(selector)!.checked;
    expect(isChecked('#providerToggleTmdb')).toBe(true);
    const providerSettings = {
      tmdb: false,
      jikan: true,
      anilist: true,
      includeAdult: true,
      adultDisplayMode: 'hide',
      titlePreference: ['native', 'english', 'romaji'],
    };
    const file = {
      name: 'export.json',
      text: async () =>
        JSON.stringify({
          data: createDefaultStorageData(),
          images: [],
          preferences: { providerSettings },
        }),
    };
    const input = root.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    [...root.querySelectorAll('button')]
      .find((button) => button.textContent.trim() === 'Confirm Import')!
      .click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.textContent).toContain('Data imported successfully');
    });
    expect(isChecked('#providerToggleTmdb')).toBe(false);
    expect(isChecked('#includeAdultToggle')).toBe(true);
    expect(isChecked('[value="hide"]')).toBe(true);
    expect(root.querySelector('li')?.textContent).toContain('Native');
  });
});
