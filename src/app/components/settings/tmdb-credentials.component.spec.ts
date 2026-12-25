import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { TmdbCredential, TmdbSettingsService } from '../../services/tmdb-settings.service';
import { TmdbCredentialsComponent } from './tmdb-credentials.component';

describe('TmdbCredentialsComponent', () => {
  function configure(credentials: { token: string; key: string; credential: TmdbCredential }) {
    const tmdbSettingsService = {
      token: vi.fn(() => credentials.token),
      key: vi.fn(() => credentials.key),
      getCredential: vi.fn(() => credentials.credential),
      saveCredentials: vi.fn().mockReturnValue(true),
      clearCredentials: vi.fn().mockReturnValue(true),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: TmdbSettingsService, useValue: tmdbSettingsService }],
    });
    return tmdbSettingsService;
  }

  it('does not show a TMDB status message on initial load with saved credentials', async () => {
    configure({
      token: 'read-token',
      key: 'api-key',
      credential: { type: 'read-token', value: 'read-token' },
    });
    const fixture = TestBed.createComponent(TmdbCredentialsComponent);

    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.message()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('TMDB read access token saved');
  });

  it('shows TMDB logo attribution', async () => {
    configure({
      token: '',
      key: '',
      credential: null,
    });
    const fixture = TestBed.createComponent(TmdbCredentialsComponent);

    fixture.detectChanges();
    await fixture.whenStable();

    const logo = fixture.nativeElement.querySelector('img[alt="TMDB"]') as HTMLImageElement;
    const link = fixture.nativeElement.querySelector(
      'a[href="https://www.themoviedb.org"]',
    ) as HTMLAnchorElement;

    expect(logo).toBeDefined();
    expect(logo.src).toContain('/assets/2/v4/logos/v2/blue_square_2-');
    expect(link).toBeDefined();
    expect(fixture.nativeElement.textContent).toContain(
      'This product uses the TMDB API but is not endorsed or certified by TMDB.',
    );
  });

  it('shows a TMDB status message after saving credentials', () => {
    const tmdbSettingsService = configure({
      token: 'read-token',
      key: 'api-key',
      credential: { type: 'read-token', value: 'read-token' },
    });
    const fixture = TestBed.createComponent(TmdbCredentialsComponent);

    fixture.componentInstance.save();

    expect(tmdbSettingsService.saveCredentials).toHaveBeenCalledWith('read-token', 'api-key');
    expect(fixture.componentInstance.message()).toBe(
      'TMDB read access token saved and will be used first.',
    );
  });

  it('shows a TMDB status message after clearing credentials', () => {
    const tmdbSettingsService = configure({
      token: 'read-token',
      key: 'api-key',
      credential: { type: 'read-token', value: 'read-token' },
    });
    const fixture = TestBed.createComponent(TmdbCredentialsComponent);

    fixture.componentInstance.clear();

    expect(tmdbSettingsService.clearCredentials).toHaveBeenCalled();
    expect(fixture.componentInstance.message()).toBe('TMDB credentials cleared.');
  });

  it('shows the API key fallback message after saving only an API key', () => {
    configure({
      token: '',
      key: 'api-key',
      credential: { type: 'api-key', value: 'api-key' },
    });
    const fixture = TestBed.createComponent(TmdbCredentialsComponent);
    fixture.componentInstance.token.set('');
    fixture.componentInstance.apiKey.set('api-key');

    fixture.componentInstance.save();

    expect(fixture.componentInstance.message()).toBe(
      'TMDB API key saved and will be used as fallback.',
    );
  });
});
