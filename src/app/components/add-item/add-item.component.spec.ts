import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { GroupService } from '../../services/group.service';
import { WatchListService } from '../../services/watch-list.service';
import { createSuggestionProviders } from '../../services/suggestion-search.test-utils';
import { ImageStorageService } from '../../services/image-storage.service';
import { ProviderSettingsService } from '../../services/provider-settings.service';
import { Item, SuggestionSource } from '../../models/item.model';
import { ProviderDetails, Suggestion } from '../../models/suggestion.model';
import { createDefaultItemFormValue } from '../../domain/item-form';
import { AddItemComponent } from './add-item.component';
import { vi } from 'vitest';
import { Observable, Subject, defer, of, throwError } from 'rxjs';

function createSuggestion(
  overrides: Partial<Suggestion> & Pick<Suggestion, 'id' | 'title' | 'type'>,
): Suggestion {
  return {
    source: 'tmdb',
    isAdult: false,
    ...overrides,
  };
}

describe('AddItemComponent', () => {
  let suggestionSearchService: ReturnType<typeof createSuggestionProviders>;
  const existingItems: Item[] = [
    {
      id: 'item-1',
      title: 'Existing Show',
      type: 'series',
      groupId: 'ungrouped',
      status: 'not-started',
      isAdult: false,
      progress: {
        season: 1,
        episode: 1,
        seasons: [],
      },
      watchHistory: [],
      createdAt: '2026-05-01T10:00:00.000Z',
    },
  ];

  beforeEach(() => {
    suggestionSearchService = createSuggestionProviders();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: WatchListService,
          useValue: {
            items: signal(existingItems),
            addItem: vi.fn().mockResolvedValue({ value: undefined, durability: 'persistent' }),
          },
        },
        {
          provide: GroupService,
          useValue: {
            groups: signal([{ id: 'ungrouped', name: 'Ungrouped', order: 0 }]),
          },
        },
        ...suggestionSearchService.providers,
      ],
    });
    const settings = TestBed.inject(ProviderSettingsService);
    for (const source of ['tmdb', 'jikan', 'anilist'] as const) {
      settings.setEnabled(source, true);
    }
  });

  it('switches title search providers, clearing results and cancelling the previous search immediately', async () => {
    vi.useFakeTimers();
    try {
      const search = suggestionSearchService.search;
      const lateResults = new Subject<Suggestion[]>();
      const oldResult = createSuggestion({ id: 1, title: 'Old provider result', type: 'series' });
      const newResult = createSuggestion({
        source: 'jikan',
        id: 2,
        title: 'New provider result',
        type: 'series',
      });
      search
        .mockReturnValueOnce(of([oldResult]))
        .mockReturnValueOnce(lateResults)
        .mockReturnValueOnce(of([newResult]));
      const fixture = TestBed.createComponent(AddItemComponent);
      const root = fixture.nativeElement as HTMLElement;
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);

      const title = root.querySelector<HTMLInputElement>('input[name="title"]')!;
      title.value = 'Naruto';
      title.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(400);
      fixture.detectChanges();
      expect(search).toHaveBeenLastCalledWith('Naruto', 'tmdb');
      expect(root.textContent).toContain('Old provider result');

      title.value = 'Naruto Shippuden';
      title.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(400);

      const provider = root.querySelector<HTMLButtonElement>(
        'button[aria-label="Title search provider: TMDB"]',
      )!;
      expect(provider.textContent?.trim()).toBe('');
      expect(provider.querySelector('img')?.getAttribute('src')).toBe('icons/providers/tmdb.svg');
      expect(provider.title).toBe('Search with TMDB');
      expect(
        provider.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      provider.click();
      fixture.detectChanges();
      const options = [...root.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
      expect(options.map((option) => option.textContent?.replace('✓', '').trim())).toEqual([
        'TMDB',
        'Jikan',
        'AniList',
      ]);
      options[1].click();
      fixture.detectChanges();
      expect(provider.getAttribute('aria-label')).toBe('Title search provider: Jikan');
      expect(root.querySelector('[role="menu"]')).toBeNull();
      expect(root.textContent).not.toContain('Old provider result');

      lateResults.next([oldResult]);
      lateResults.complete();
      fixture.detectChanges();
      expect(root.textContent).not.toContain('Old provider result');
      await vi.advanceTimersByTimeAsync(400);
      fixture.detectChanges();
      expect(search).toHaveBeenLastCalledWith('Naruto Shippuden', 'jikan');
      expect(root.textContent).toContain('New provider result');
    } finally {
      vi.useRealTimers();
    }
  });

  it.each<{ sources: SuggestionSource[] }>([
    { sources: ['jikan'] },
    { sources: ['jikan', 'anilist'] },
    { sources: [] },
  ])('uses enabled title search providers: $sources', async ({ sources }) => {
    vi.useFakeTimers();
    try {
      const settings = TestBed.inject(ProviderSettingsService);
      for (const source of ['tmdb', 'jikan', 'anilist'] as const) {
        settings.setEnabled(source, sources.includes(source));
      }
      const search = suggestionSearchService.search;
      const fixture = TestBed.createComponent(AddItemComponent);
      const root = fixture.nativeElement as HTMLElement;
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);

      const provider = root.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
      if (sources.length > 1) {
        expect(provider!.getAttribute('aria-label')).toBe('Title search provider: Jikan');
        provider!.click();
        fixture.detectChanges();
        const options = [...root.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
        expect(options.map((option) => option.textContent?.replace('✓', '').trim())).toEqual([
          'Jikan',
          'AniList',
        ]);
        expect(options[0].getAttribute('aria-checked')).toBe('true');
      } else {
        expect(provider).toBeNull();
      }
      const title = root.querySelector<HTMLInputElement>('input[name="title"]')!;
      title.value = 'Naruto';
      title.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(400);
      if (sources.length) {
        expect(search).toHaveBeenCalledWith('Naruto', sources[0]);
      } else {
        expect(search).not.toHaveBeenCalled();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('supports keyboard navigation and dismissal of the provider menu without changing the search', async () => {
    const fixture = TestBed.createComponent(AddItemComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
    const trigger = root.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
    const key = (value: string) => {
      const event = new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true });
      document.activeElement!.dispatchEvent(event);
      fixture.detectChanges();
      return event;
    };
    trigger.focus();
    key('ArrowUp');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement?.textContent?.trim()).toBe('AniList');
    key('ArrowDown');
    expect(document.activeElement?.getAttribute('aria-checked')).toBe('true');
    key('End');
    expect(document.activeElement?.textContent?.trim()).toBe('AniList');
    key('Home');
    expect(document.activeElement?.getAttribute('aria-checked')).toBe('true');
    expect(key('Escape').defaultPrevented).toBe(true);
    expect(root.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    key('ArrowDown');
    expect(key('Tab').defaultPrevented).toBe(false);
    expect(root.querySelector('[role="menu"]')).toBeNull();
    expect(suggestionSearchService.search).not.toHaveBeenCalled();
    expect(TestBed.inject(WatchListService).addItem).not.toHaveBeenCalled();
  });

  it('dismisses the provider menu on outside click or when focus leaves, and preserves the current provider', async () => {
    const fixture = TestBed.createComponent(AddItemComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
    const trigger = root.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
    trigger.click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[role="menuitemradio"][aria-checked="true"]')!.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    trigger.click();
    fixture.detectChanges();
    document.body.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="menu"]')).toBeNull();
    trigger.click();
    fixture.detectChanges();
    root.querySelector<HTMLInputElement>('input[name="title"]')!.focus();
    fixture.detectChanges();
    expect(root.querySelector('[role="menu"]')).toBeNull();
    expect(trigger.getAttribute('aria-label')).toBe('Title search provider: TMDB');
    expect(suggestionSearchService.search).not.toHaveBeenCalled();
  });

  it('focuses the title on opening without stealing focus on later updates', async () => {
    const fixture = TestBed.createComponent(AddItemComponent);
    const root = fixture.nativeElement as HTMLElement;

    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.activeElement).toBe(root.querySelector('input[name="title"]'));

    const typeSelect = root.querySelector<HTMLSelectElement>('select[name="type"]');
    typeSelect?.focus();
    fixture.componentInstance.onTitleChanged('Breaking');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.activeElement).toBe(typeSelect);
  });

  it('shows a duplicate hint for an existing title with different casing and whitespace', async () => {
    const fixture = TestBed.createComponent(AddItemComponent);

    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.title.set('  existing show  ');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'An item named "Existing Show" already exists.',
    );
  });

  it('does not block submitting an item with a duplicate title', async () => {
    const fixture = TestBed.createComponent(AddItemComponent);
    const watchListService = TestBed.inject(WatchListService);
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate');

    await fixture.componentInstance.onSubmit({
      title: 'Existing Show',
      type: 'series',
      groupId: 'ungrouped',
      status: 'not-started',
      isAdult: false,
      season: 1,
      episode: 1,
      seasons: [],
      startImmediately: false,
    });

    await Promise.resolve();

    expect(watchListService.addItem).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/items']);
  });

  it('clears suggestions after selecting a suggestion', async () => {
    vi.useFakeTimers();
    try {
      const suggestion = createSuggestion({
        id: 1396,
        title: 'Breaking Bad',
        type: 'series',
        year: '2008',
      });
      suggestionSearchService.search.mockReturnValue(of([suggestion]));
      const caller = TestBed.createComponent(AddItemComponent).componentInstance;
      caller.onTitleChanged('Breaking');
      await vi.advanceTimersByTimeAsync(400);
      expect(caller.suggestions()).toEqual([suggestion]);

      caller.onSuggestionSelected(suggestion);

      expect(caller.title()).toBe('Breaking Bad');
      expect(caller.suggestions()).toEqual([]);
      expect(caller.suggestionsLoading()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('autofills seasons after selecting a TMDB series suggestion', () => {
    vi.mocked(suggestionSearchService.getDetails).mockReturnValue(
      of({
        genres: [],
        seasons: [
          {
            seasonNumber: 1,
            totalEpisodes: 7,
            firstEpisodeAirDate: '2008-01-20',
          },
        ],
      }),
    );
    const fixture = TestBed.createComponent(AddItemComponent);

    fixture.componentInstance.onSuggestionSelected(
      createSuggestion({
        id: 1396,
        title: 'Breaking Bad',
        type: 'series',
        year: '2008',
        posterUrl: 'https://image.tmdb.org/t/p/w342/breaking-bad.jpg',
      }),
    );

    expect(suggestionSearchService.getDetails).toHaveBeenCalledWith({ source: 'tmdb', id: 1396 });
    expect(fixture.componentInstance.autofillPatch()).toEqual({
      id: 2,
      value: {
        seasons: [
          {
            seasonNumber: 1,
            totalEpisodes: 7,
            firstEpisodeAirDate: '2008-01-20',
          },
        ],
      },
    });
  });

  it('autofills seasons after selecting a Jikan OVA suggestion', () => {
    vi.mocked(suggestionSearchService.getDetails).mockReturnValue(
      of({
        genres: [],
        seasons: [
          {
            seasonNumber: 1,
            totalEpisodes: 4,
            firstEpisodeAirDate: '2020-01-01',
          },
        ],
      }),
    );
    const fixture = TestBed.createComponent(AddItemComponent);

    fixture.componentInstance.onSuggestionSelected(
      createSuggestion({
        id: 999,
        source: 'jikan',
        title: 'OVA Title',
        type: 'ova',
        isAdult: false,
        year: '2020',
      }),
    );

    expect(suggestionSearchService.getDetails).toHaveBeenCalledWith({ source: 'jikan', id: 999 });
    expect(fixture.componentInstance.autofillPatch()).toEqual({
      id: 2,
      value: {
        seasons: [
          {
            seasonNumber: 1,
            totalEpisodes: 4,
            firstEpisodeAirDate: '2020-01-01',
          },
        ],
      },
    });
  });

  it('does not autofill seasons for movie suggestions', () => {
    suggestionSearchService.getDetails.mockReturnValue(
      of({ seasons: [{ seasonNumber: 1 }], genres: [] }),
    );
    const fixture = TestBed.createComponent(AddItemComponent);

    fixture.componentInstance.onSuggestionSelected(
      createSuggestion({
        id: 11,
        title: 'Star Wars',
        type: 'movie',
        year: '1977',
        posterUrl: 'https://image.tmdb.org/t/p/w342/star-wars.jpg',
      }),
    );

    expect(suggestionSearchService.getDetails).toHaveBeenCalledWith({ source: 'tmdb', id: 11 });
    expect(fixture.componentInstance.autofillPatch()).toEqual({
      id: 1,
      value: { season: 1, episode: 1, seasons: [] },
    });
  });

  it('does not apply stale TMDB details after the title changes', () => {
    const details = new Subject<ProviderDetails>();
    vi.mocked(suggestionSearchService.getDetails).mockReturnValue(details.asObservable());
    const fixture = TestBed.createComponent(AddItemComponent);

    fixture.componentInstance.onSuggestionSelected(
      createSuggestion({ id: 1396, title: 'Breaking Bad', type: 'series', year: '2008' }),
    );
    fixture.componentInstance.onTitleChanged('Different show');
    details.next({
      genres: [],
      seasons: [
        {
          seasonNumber: 1,
          totalEpisodes: 7,
        },
      ],
    });

    expect(fixture.componentInstance.autofillPatch()).toBeNull();
  });

  it('does not apply stale poster from a series when the title changes before details resolve', () => {
    const details = new Subject<ProviderDetails>();
    vi.mocked(suggestionSearchService.getDetails).mockReturnValue(details.asObservable());
    const fixture = TestBed.createComponent(AddItemComponent);

    fixture.componentInstance.onSuggestionSelected(
      createSuggestion({
        id: 1396,
        title: 'Breaking Bad',
        type: 'series',
        year: '2008',
        posterUrl: 'https://image.tmdb.org/t/p/w342/breaking-bad.jpg',
      }),
    );
    fixture.componentInstance.onTitleChanged('Different show');
    details.next({
      genres: [],
      seasons: [
        {
          seasonNumber: 1,
          totalEpisodes: 7,
        },
      ],
    });

    expect(fixture.componentInstance.autofillPatch()).toBeNull();
  });

  it('does not apply stale poster from a series when a movie is selected before details resolve', () => {
    const details = new Subject<ProviderDetails>();
    vi.mocked(suggestionSearchService.getDetails).mockReturnValue(details.asObservable());
    const fixture = TestBed.createComponent(AddItemComponent);

    fixture.componentInstance.onSuggestionSelected(
      createSuggestion({
        id: 1396,
        title: 'Breaking Bad',
        type: 'series',
        year: '2008',
        posterUrl: 'https://image.tmdb.org/t/p/w342/breaking-bad.jpg',
      }),
    );
    fixture.componentInstance.onSuggestionSelected(
      createSuggestion({
        id: 11,
        title: 'Star Wars',
        type: 'movie',
        year: '1977',
        posterUrl: 'https://image.tmdb.org/t/p/w342/star-wars.jpg',
      }),
    );
    details.next({
      genres: [],
      seasons: [
        {
          seasonNumber: 1,
          totalEpisodes: 7,
        },
      ],
    });

    expect(fixture.componentInstance.autofillPatch()).toEqual({
      id: 2,
      value: { season: 1, episode: 1, seasons: [] },
    });
  });

  it('cancels the previous TMDB details request when another series is selected', () => {
    let firstRequestUnsubscribed = false;
    vi.mocked(suggestionSearchService.getDetails)
      .mockReturnValueOnce(
        new Observable((subscriber) => {
          subscriber.next({
            genres: [],
            seasons: [
              {
                seasonNumber: 1,
                totalEpisodes: 7,
              },
            ],
          });
          return () => {
            firstRequestUnsubscribed = true;
          };
        }),
      )
      .mockReturnValueOnce(
        of({
          genres: [],
          seasons: [
            {
              seasonNumber: 1,
              totalEpisodes: 10,
            },
          ],
        }),
      );
    const fixture = TestBed.createComponent(AddItemComponent);

    fixture.componentInstance.onSuggestionSelected(
      createSuggestion({ id: 1396, title: 'Breaking Bad', type: 'series', year: '2008' }),
    );
    fixture.componentInstance.onSuggestionSelected(
      createSuggestion({ id: 66732, title: 'Stranger Things', type: 'series', year: '2016' }),
    );

    expect(firstRequestUnsubscribed).toBe(true);
    expect(suggestionSearchService.getDetails).toHaveBeenCalledWith({ source: 'tmdb', id: 1396 });
    expect(suggestionSearchService.getDetails).toHaveBeenCalledWith({ source: 'tmdb', id: 66732 });
    expect(fixture.componentInstance.autofillPatch()).toEqual({
      id: 4,
      value: {
        seasons: [
          {
            seasonNumber: 1,
            totalEpisodes: 10,
          },
        ],
      },
    });
  });

  it('clears pending autofill details after the title changes', () => {
    const fixture = TestBed.createComponent(AddItemComponent);
    fixture.componentInstance.autofillPatch.set({
      id: 1,
      value: {
        seasons: [
          {
            seasonNumber: 1,
            totalEpisodes: 7,
          },
        ],
      },
    });

    fixture.componentInstance.onTitleChanged('Different show');

    expect(fixture.componentInstance.autofillPatch()).toBeNull();
  });

  it('shows an error and keeps searching after a failed request', async () => {
    vi.useFakeTimers();
    const search = vi.mocked(suggestionSearchService.search);
    try {
      search
        .mockReturnValueOnce(throwError(() => new Error('unavailable')))
        .mockReturnValueOnce(
          of([createSuggestion({ id: 1396, title: 'Breaking Bad', type: 'series', year: '2008' })]),
        );
      const fixture = TestBed.createComponent(AddItemComponent);

      fixture.componentInstance.onTitleChanged('bad query');
      await vi.advanceTimersByTimeAsync(400);

      expect(fixture.componentInstance.suggestions()).toEqual([]);
      expect(fixture.componentInstance.suggestionsLoading()).toBe(false);
      expect(fixture.componentInstance.suggestionsError()).toBe('Suggestions are unavailable.');

      fixture.componentInstance.onTitleChanged('good query');
      await vi.advanceTimersByTimeAsync(400);

      expect(fixture.componentInstance.suggestions()).toEqual([
        createSuggestion({ id: 1396, title: 'Breaking Bad', type: 'series', year: '2008' }),
      ]);
      expect(fixture.componentInstance.suggestionsError()).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not search again for whitespace-only title changes', async () => {
    vi.useFakeTimers();
    const search = vi.mocked(suggestionSearchService.search);
    try {
      const fixture = TestBed.createComponent(AddItemComponent);

      fixture.componentInstance.onTitleChanged('Breaking');
      await vi.advanceTimersByTimeAsync(400);
      fixture.componentInstance.onTitleChanged('Breaking ');
      await vi.advanceTimersByTimeAsync(400);

      expect(search).toHaveBeenCalledTimes(1);
      expect(search).toHaveBeenCalledWith('Breaking', 'tmdb');
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not run a pending debounced search after selecting a suggestion', async () => {
    vi.useFakeTimers();
    const search = vi.mocked(suggestionSearchService.search);
    try {
      const fixture = TestBed.createComponent(AddItemComponent);

      fixture.componentInstance.onTitleChanged('Breakin');
      await vi.advanceTimersByTimeAsync(100);
      fixture.componentInstance.onSuggestionSelected(
        createSuggestion({ id: 1396, title: 'Breaking Bad', type: 'series', year: '2008' }),
      );
      await vi.advanceTimersByTimeAsync(400);

      expect(search).not.toHaveBeenCalled();
      expect(fixture.componentInstance.title()).toBe('Breaking Bad');
      expect(fixture.componentInstance.suggestions()).toEqual([]);
      expect(fixture.componentInstance.suggestionsLoading()).toBe(false);
      expect(fixture.componentInstance.suggestionsError()).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([100, 400])(
    'cancels same-title selection after %i ms without restoring suggestions',
    async (elapsed) => {
      vi.useFakeTimers();
      try {
        const response = new Subject<Suggestion[]>();
        suggestionSearchService.search.mockReturnValue(response);
        const fixture = TestBed.createComponent(AddItemComponent);
        const caller = fixture.componentInstance;
        const suggestion = createSuggestion({ id: 1, title: 'Breaking Bad', type: 'movie' });
        caller.onTitleChanged(suggestion.title);
        await vi.advanceTimersByTimeAsync(elapsed);
        const callsBeforeSelection = suggestionSearchService.search.mock.calls.length;
        caller.onSuggestionSelected(suggestion);
        response.next([suggestion]);
        await vi.advanceTimersByTimeAsync(400);
        expect(suggestionSearchService.search).toHaveBeenCalledTimes(callsBeforeSelection);
        expect(caller.suggestions()).toEqual([]);
        expect(caller.suggestionsLoading()).toBe(false);
        expect(caller.title()).toBe(suggestion.title);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('searches user input typed immediately after selecting a suggestion', async () => {
    vi.useFakeTimers();
    try {
      const caller = TestBed.createComponent(AddItemComponent).componentInstance;
      caller.onTitleChanged('Breakin');
      await vi.advanceTimersByTimeAsync(100);
      caller.onSuggestionSelected(
        createSuggestion({ id: 1, title: 'Breaking Bad', type: 'movie' }),
      );
      await vi.advanceTimersByTimeAsync(100);
      caller.onTitleChanged('Different show');
      await vi.advanceTimersByTimeAsync(400);
      expect(suggestionSearchService.search).toHaveBeenCalledExactlyOnceWith(
        'Different show',
        'tmdb',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens with the title, start checkbox and submit button outside a closed Details section', async () => {
    const fixture = TestBed.createComponent(AddItemComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
    const details = root.querySelector('details')!;

    expect(details.open).toBe(false);
    for (const selector of ['#title', '[name="startImmediately"]', 'button[type="submit"]']) {
      const element = root.querySelector(selector);
      expect(element).not.toBeNull();
      expect(details.contains(element)).toBe(false);
    }
    for (const selector of [
      'app-poster-picker',
      '#type',
      '#groupId',
      '#isAdult',
      '#season',
      '#episode',
      'app-season-editor',
    ]) {
      expect(details.querySelector(selector)).not.toBeNull();
    }
  });

  it('adds a title by hand with a field edited in Details', async () => {
    const fixture = TestBed.createComponent(AddItemComponent);
    const root = fixture.nativeElement as HTMLElement;
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture.detectChanges();
    await fixture.whenStable();
    const details = root.querySelector('details')!;
    const toggled = new Promise((resolve) =>
      details.addEventListener('toggle', resolve, { once: true }),
    );
    root.querySelector('summary')!.click();
    await toggled;

    const title = root.querySelector<HTMLInputElement>('#title')!;
    title.value = 'My film';
    title.dispatchEvent(new Event('input'));
    const type = root.querySelector<HTMLSelectElement>('#type')!;
    type.value = 'movie';
    type.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(details.open).toBe(true);
    root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();

    expect(TestBed.inject(WatchListService).addItem).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: 'My film', type: 'movie' }),
    );
  });

  it('opens Details when the poster of a picked result cannot be saved', async () => {
    vi.spyOn(TestBed.inject(ImageStorageService), 'storeUrl').mockRejectedValue(
      new Error('Poster download failed.'),
    );
    suggestionSearchService.search.mockReturnValue(
      of([
        createSuggestion({
          id: 11,
          title: 'Star Wars',
          type: 'movie',
          posterUrl: 'https://example.com/poster.jpg',
        }),
      ]),
    );
    const fixture = TestBed.createComponent(AddItemComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
    const details = root.querySelector('details')!;
    const title = root.querySelector<HTMLInputElement>('#title')!;
    title.value = 'Star';
    title.dispatchEvent(new Event('input'));
    const result = await vi.waitFor(() => {
      fixture.detectChanges();
      const button = [...root.querySelectorAll('button')].find((button) =>
        button.textContent?.includes('Star Wars'),
      );
      expect(button).toBeDefined();
      return button!;
    });
    expect(details.open).toBe(false);

    result.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(details.open).toBe(true);
    expect(details.textContent).toContain('Poster download failed.');
    expect(root.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
  });

  describe('saved details', () => {
    const movie = createSuggestion({ id: 11, title: 'Star Wars', type: 'movie', year: '1977' });
    const series = createSuggestion({
      id: 1396,
      title: 'Breaking Bad',
      type: 'series',
      year: '2008',
    });

    beforeEach(() => {
      vi.useFakeTimers();
      vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    });
    afterEach(() => vi.useRealTimers());

    function open() {
      const fixture = TestBed.createComponent(AddItemComponent);
      fixture.detectChanges();
      return { fixture, component: fixture.componentInstance };
    }

    function submit(
      component: AddItemComponent,
      { title, type }: Pick<Suggestion, 'title' | 'type'>,
    ) {
      return component.onSubmit({ ...createDefaultItemFormValue(), title, type });
    }

    function savedItem() {
      const { addItem } = TestBed.inject(WatchListService);
      expect(addItem).toHaveBeenCalledOnce();
      return vi.mocked(addItem).mock.calls[0][0];
    }

    it.each([
      { suggestion: movie, details: { source: 'tmdb', id: 11, year: 1977 } },
      { suggestion: series, details: { source: 'tmdb', id: 1396, year: 2008 } },
    ])('saves provider details with a $suggestion.type', async ({ suggestion, details }) => {
      suggestionSearchService.getDetails.mockReturnValue(
        of({ seasons: [], runtimeMinutes: 47, genres: ['Drama', 'Crime'] }),
      );
      const { component } = open();
      component.onSuggestionSelected(suggestion);
      await submit(component, suggestion);

      expect(savedItem()).toMatchObject({ title: suggestion.title });
      expect(savedItem().details).toEqual({
        ...details,
        runtimeMinutes: 47,
        genres: ['Drama', 'Crime'],
      });
    });

    it.each([undefined, '', '19x7', '1977-05'])('leaves out the unusable year %j', async (year) => {
      const { component } = open();
      component.onSuggestionSelected({ ...movie, year });
      await submit(component, movie);

      expect(savedItem().details).toEqual({ source: 'tmdb', id: 11, genres: [] });
    });

    it('saves no details for a title typed by hand', async () => {
      const { component } = open();
      component.onTitleChanged('My film');
      await submit(component, { title: 'My film', type: 'movie' });

      expect(savedItem().title).toBe('My film');
      expect(savedItem().details).toBeUndefined();
    });

    it('saves no details when the title changed after picking a suggestion', async () => {
      suggestionSearchService.getDetails.mockReturnValue(
        of({ seasons: [], runtimeMinutes: 121, genres: ['Adventure'] }),
      );
      const { component } = open();
      component.onSuggestionSelected(movie);
      component.onTitleChanged('Star Wars fan cut');
      await submit(component, { title: 'Star Wars fan cut', type: 'movie' });

      expect(savedItem().details).toBeUndefined();
    });

    it.each([
      { edit: ' Star Wars ', saved: { title: 'Star Wars', runtimeMinutes: 121, totalEpisodes: 3 } },
      { edit: 'Star Wars 2', saved: { title: 'Star Wars 2' } },
    ])('submits the form after the picked title is edited to "$edit"', async ({ edit, saved }) => {
      const response = new Subject<ProviderDetails>();
      suggestionSearchService.search.mockReturnValue(of([{ ...series, title: 'Star Wars' }]));
      suggestionSearchService.getDetails.mockReturnValue(response);
      const { fixture } = open();
      const root = fixture.nativeElement as HTMLElement;
      const type = async (title: string) => {
        const input = root.querySelector<HTMLInputElement>('#title')!;
        input.value = title;
        input.dispatchEvent(new Event('input'));
        await vi.advanceTimersByTimeAsync(400);
        fixture.detectChanges();
      };
      await vi.advanceTimersByTimeAsync(0);
      await type('Star');
      [...root.querySelectorAll('button')]
        .find((button) => button.textContent?.includes('(2008)'))!
        .click();
      fixture.detectChanges();
      await type(edit);
      response.next({
        seasons: [{ seasonNumber: 1, totalEpisodes: 3 }],
        runtimeMinutes: 121,
        genres: ['Adventure'],
      });
      response.complete();
      fixture.detectChanges();
      root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await vi.advanceTimersByTimeAsync(0);

      const { title, details, progress } = savedItem();
      expect({
        title,
        runtimeMinutes: details?.runtimeMinutes,
        totalEpisodes: progress?.seasons.at(0)?.totalEpisodes,
      }).toEqual(saved);
    });

    it('saves only the details of the second suggestion while the first is still loading', async () => {
      const first = new Subject<ProviderDetails>();
      const second = new Subject<ProviderDetails>();
      suggestionSearchService.getDetails.mockReturnValueOnce(first).mockReturnValueOnce(second);
      const { component } = open();
      component.onSuggestionSelected(series);
      component.onSuggestionSelected(movie);
      const submitted = submit(component, movie);
      first.next({ seasons: [], runtimeMinutes: 47, genres: ['Drama'] });
      await vi.advanceTimersByTimeAsync(0);
      expect(TestBed.inject(WatchListService).addItem).not.toHaveBeenCalled();
      second.next({ seasons: [], runtimeMinutes: 121, genres: ['Adventure'] });
      await submitted;

      expect(savedItem().details).toEqual({
        source: 'tmdb',
        id: 11,
        year: 1977,
        runtimeMinutes: 121,
        genres: ['Adventure'],
      });
    });

    it('saves source, id and year when the request fails', async () => {
      suggestionSearchService.getDetails.mockReturnValue(throwError(() => new Error('offline')));
      const { component } = open();
      component.onSuggestionSelected(movie);
      await submit(component, movie);

      expect(savedItem().details).toEqual({ source: 'tmdb', id: 11, year: 1977, genres: [] });
    });

    it('keeps the form busy until a slow request arrives and requests only once', async () => {
      const response = new Subject<ProviderDetails>();
      let requests = 0;
      suggestionSearchService.getDetails.mockReturnValue(
        defer(() => {
          requests++;
          return response;
        }),
      );
      const { fixture, component } = open();
      const fieldset = (fixture.nativeElement as HTMLElement).querySelector('fieldset')!;
      component.onSuggestionSelected(movie);
      const submitted = submit(component, movie);
      await vi.advanceTimersByTimeAsync(2999);
      fixture.detectChanges();
      expect(fieldset.disabled).toBe(true);
      expect(TestBed.inject(WatchListService).addItem).not.toHaveBeenCalled();

      response.next({ seasons: [], runtimeMinutes: 121, genres: ['Adventure'] });
      response.complete();
      await submitted;
      fixture.detectChanges();
      expect(fieldset.disabled).toBe(false);
      expect(savedItem().details).toMatchObject({ runtimeMinutes: 121, genres: ['Adventure'] });
      expect(requests).toBe(1);
    });

    it('saves without runtime and genres when the request takes longer than 3 seconds', async () => {
      const response = new Subject<ProviderDetails>();
      suggestionSearchService.getDetails.mockReturnValue(response);
      const { component } = open();
      component.onSuggestionSelected(movie);
      const submitted = submit(component, movie);
      await vi.advanceTimersByTimeAsync(3000);
      response.next({ seasons: [], runtimeMinutes: 121, genres: ['Adventure'] });
      await submitted;

      expect(savedItem().details).toEqual({ source: 'tmdb', id: 11, year: 1977, genres: [] });
    });
  });
});
