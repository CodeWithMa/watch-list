import { TestBed } from '@angular/core/testing';
import { ProviderSettingsService } from '../../services/provider-settings.service';
import { ProviderPreferencesComponent } from './provider-preferences.component';

describe('ProviderPreferencesComponent', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  function render() {
    const fixture = TestBed.createComponent(ProviderPreferencesComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const click = (selector: string) => {
      root.querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
    };
    const isChecked = (selector: string) => root.querySelector<HTMLInputElement>(selector)!.checked;
    const titles = () =>
      [...root.querySelectorAll('li')].map((li) => /\((\w+)\)/.exec(li.textContent)?.[1]);
    return { click, isChecked, titles, settings: TestBed.inject(ProviderSettingsService).settings };
  }

  it.each([
    ['tmdb', '#providerToggleTmdb'],
    ['jikan', '#providerToggleJikan'],
    ['anilist', '#providerToggleAnilist'],
  ] as const)('turns %s off and on again', (source, toggle) => {
    const { click, isChecked, settings } = render();
    expect(isChecked(toggle)).toBe(true);
    click(toggle);
    expect(settings()[source]).toBe(false);
    click(toggle);
    expect(settings()[source]).toBe(true);
  });

  it('includes adult results', () => {
    const { click, isChecked, settings } = render();
    expect(isChecked('#includeAdultToggle')).toBe(false);
    click('#includeAdultToggle');
    expect(settings().includeAdult).toBe(true);
  });

  it('selects how adult titles are displayed', () => {
    const { click, isChecked, settings } = render();
    expect(isChecked('[value="blur"]')).toBe(true);
    click('[value="hide"]');
    expect(settings().adultDisplayMode).toBe('hide');
    expect(isChecked('[value="hide"]')).toBe(true);
    expect(isChecked('[value="blur"]')).toBe(false);
  });

  it('reorders and resets the title languages', () => {
    const { click, titles, settings } = render();
    click('[aria-label="Move Native up"]');
    expect(titles()).toEqual(['romaji', 'native', 'english']);
    click('[aria-label="Move Romaji down"]');
    expect(titles()).toEqual(['native', 'romaji', 'english']);
    expect(settings().titlePreference).toEqual(['native', 'romaji', 'english']);
    click('[aria-label="Reset title language order to default"]');
    expect(titles()).toEqual(['romaji', 'english', 'native']);
  });
});
