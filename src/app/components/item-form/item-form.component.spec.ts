import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Group } from '../../models/group.model';
import { createSuggestionProviders } from '../../services/suggestion-search.test-utils';
import { ImageStorageService } from '../../services/image-storage.service';
import { ProviderSettingsService } from '../../services/provider-settings.service';
import { ItemFormComponent } from './item-form.component';
import { vi } from 'vitest';
import { Subject, firstValueFrom } from 'rxjs';
import { createDefaultItemFormValue } from '../../domain/item-form';

describe('ItemFormComponent', () => {
  const groups: Group[] = [
    {
      id: 'ungrouped',
      name: 'Ungrouped',
      order: 0,
    },
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ...createSuggestionProviders().providers,
        {
          provide: ImageStorageService,
          useValue: {
            getUrl: vi.fn(() => Promise.resolve(null)),
            storeUrl: vi.fn(() => Promise.resolve('image-1')),
            storeFile: vi.fn(() => Promise.resolve('image-1')),
            delete: vi.fn(() => Promise.resolve()),
            discardDraft: vi.fn(),
            version: signal(0).asReadonly(),
          },
        },
      ],
    });
  });

  it('applies the selected status color on first render', async () => {
    const fixture = TestBed.createComponent(ItemFormComponent);
    fixture.componentRef.setInput('groups', groups);
    fixture.componentRef.setInput('initialValue', {
      title: 'Completed Show',
      type: 'series',
      groupId: 'ungrouped',
      status: 'completed',
      isAdult: false,
      season: 1,
      episode: 8,
      seasons: [{ seasonNumber: 1, totalEpisodes: 10 }],
      startImmediately: false,
    });

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];
    const completedButton = buttons.find((button) => button.textContent?.trim() === 'Completed');

    expect(completedButton).toBeDefined();
    expect(completedButton?.className).toContain('bg-status-completed-bg-light');
    expect(completedButton?.className).toContain('border-transparent');
  });

  it('disables submit when pristine if configured', async () => {
    const fixture = TestBed.createComponent(ItemFormComponent);
    fixture.componentRef.setInput('groups', groups);
    fixture.componentRef.setInput('disableSubmitWhenPristine', true);
    fixture.componentRef.setInput('initialValue', {
      title: 'Completed Show',
      type: 'series',
      groupId: 'ungrouped',
      status: 'completed',
      isAdult: false,
      season: 1,
      episode: 8,
      seasons: [{ seasonNumber: 1, totalEpisodes: 10 }],
      startImmediately: false,
    });

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const submitButton = fixture.nativeElement.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    expect(submitButton.disabled).toBe(true);
  });

  it.each([
    ['#season', '1.5'],
    ['#episode', '1.5'],
    ['#seasonNumber0', '1.5'],
    ['#seasonEpisodes0', '1.5'],
    ['#season', '0.5'],
    ['#episode', '0.5'],
    ['#seasonNumber0', '0.5'],
    ['#seasonEpisodes0', '0.5'],
  ])(
    'blocks fractional input in %s (%s) with visible feedback and allows correction',
    async (selector, fractional) => {
      const fixture = TestBed.createComponent(ItemFormComponent);
      fixture.componentRef.setInput('groups', groups);
      fixture.componentRef.setInput('initialValue', {
        ...createDefaultItemFormValue(),
        title: 'A series',
        seasons: [{ seasonNumber: 1, totalEpisodes: 12 }],
      });
      const submitted = vi.fn();
      fixture.componentInstance.submitted.subscribe(submitted);
      fixture.detectChanges();
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;
      const input = root.querySelector<HTMLInputElement>(selector)!;

      input.value = fractional;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.componentInstance.submit();

      expect(submitted).not.toHaveBeenCalled();
      expect(root.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
      expect(root.querySelector('[role="alert"]')?.textContent).toContain('positive whole numbers');
      expect(root.querySelector<HTMLInputElement>(selector)?.value).toBe(fractional);

      const currentInput = root.querySelector<HTMLInputElement>(selector)!;
      currentInput.value = '2';
      currentInput.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(root.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
      expect(root.querySelector('[role="alert"]')).toBeNull();
      root
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      expect(submitted).toHaveBeenCalledOnce();
    },
  );

  it.each([Number.MAX_SAFE_INTEGER + 1, Infinity, NaN])(
    'blocks unsafe numeric form values %s even when supplied as an initial value',
    async (episode) => {
      const fixture = TestBed.createComponent(ItemFormComponent);
      fixture.componentRef.setInput('groups', groups);
      fixture.componentRef.setInput('initialValue', {
        ...createDefaultItemFormValue(),
        title: 'A series',
        episode,
      });
      const submitted = vi.fn();
      fixture.componentInstance.submitted.subscribe(submitted);
      fixture.detectChanges();
      await fixture.whenStable();

      fixture.componentInstance.submit();

      expect(submitted).not.toHaveBeenCalled();
      expect(fixture.componentInstance.isSubmitDisabled()).toBe(true);
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent,
      ).toContain('positive whole numbers');
    },
  );

  it('shows the duplicate title hint when provided', async () => {
    const fixture = TestBed.createComponent(ItemFormComponent);
    fixture.componentRef.setInput('groups', groups);
    fixture.componentRef.setInput(
      'duplicateTitleHint',
      'An item named "Existing Show" already exists.',
    );

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'An item named "Existing Show" already exists.',
    );
  });

  it('does not show a duplicate title hint by default', async () => {
    const fixture = TestBed.createComponent(ItemFormComponent);
    fixture.componentRef.setInput('groups', groups);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('already exists');
  });

  it('renders TMDB suggestions and applies the selected title and type', async () => {
    const fixture = TestBed.createComponent(ItemFormComponent);
    fixture.componentRef.setInput('groups', groups);
    fixture.componentRef.setInput('suggestions', [
      {
        id: 11,
        source: 'tmdb',
        title: 'Star Wars',
        type: 'movie',
        isAdult: true,
        year: '1977',
        overview: 'A space opera.',
      },
    ]);
    const selected: unknown[] = [];
    fixture.componentInstance.suggestionSelected.subscribe((suggestion) =>
      selected.push(suggestion),
    );

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];
    const suggestionButton = buttons.find((button) => button.textContent?.includes('Star Wars'));

    expect(suggestionButton).toBeDefined();
    suggestionButton?.click();

    expect(fixture.componentInstance.formValue().title).toBe('Star Wars');
    expect(fixture.componentInstance.formValue().type).toBe('movie');
    expect(fixture.componentInstance.formValue().isAdult).toBe(true);
    expect(selected).toEqual([
      {
        id: 11,
        source: 'tmdb',
        title: 'Star Wars',
        type: 'movie',
        isAdult: true,
        year: '1977',
        overview: 'A space opera.',
      },
    ]);
  });

  it('updates seasons via updateSeasons', async () => {
    const fixture = TestBed.createComponent(ItemFormComponent);
    fixture.componentRef.setInput('groups', groups);
    fixture.componentRef.setInput('initialValue', {
      title: 'Weekly Show',
      type: 'series',
      groupId: 'ungrouped',
      status: 'in-progress',
      isAdult: false,
      season: 1,
      episode: 1,
      seasons: [{ seasonNumber: 1, totalEpisodes: 10 }],
      startImmediately: false,
    });

    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.updateSeasons([
      { seasonNumber: 1, totalEpisodes: 10, firstEpisodeAirDate: '2026-05-01' },
    ]);

    expect(fixture.componentInstance.formValue().seasons[0].firstEpisodeAirDate).toBe('2026-05-01');
  });

  it('allows a movie to remain paused', async () => {
    const fixture = TestBed.createComponent(ItemFormComponent);
    fixture.componentRef.setInput('groups', groups);
    fixture.componentRef.setInput('initialValue', {
      title: 'Paused Movie',
      type: 'series',
      groupId: 'ungrouped',
      status: 'paused',
      isAdult: false,
      season: 2,
      episode: 3,
      seasons: [{ seasonNumber: 2, totalEpisodes: 10 }],
      startImmediately: false,
    });

    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.setType('movie');
    await fixture.whenStable();

    expect(fixture.componentInstance.formValue()).toMatchObject({
      title: 'Paused Movie',
      type: 'movie',
      status: 'paused',
      isAdult: false,
    });
    expect(fixture.componentInstance.itemStatuses).toContain('paused');
  });

  it('applies an autofill patch once when the patch id changes', async () => {
    const fixture = TestBed.createComponent(ItemFormComponent);
    fixture.componentRef.setInput('groups', groups);
    fixture.componentRef.setInput('initialValue', {
      title: 'Weekly Show',
      type: 'series',
      groupId: 'ungrouped',
      status: 'not-started',
      isAdult: false,
      season: 1,
      episode: 1,
      seasons: [],
      startImmediately: false,
    });

    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentRef.setInput('autofillPatch', {
      id: 1,
      value: {
        seasons: [
          {
            seasonNumber: 1,
            totalEpisodes: 10,
            firstEpisodeAirDate: '2026-05-01',
          },
        ],
      },
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.formValue().seasons).toEqual([
      {
        seasonNumber: 1,
        totalEpisodes: 10,
        firstEpisodeAirDate: '2026-05-01',
      },
    ]);
  });

  const suggestion = {
    id: 11,
    source: 'tmdb',
    title: 'Star Wars',
    type: 'movie',
    isAdult: false,
  };

  function suggestionButton(root: HTMLElement) {
    return [...root.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Star Wars'),
    )!;
  }

  async function render(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(ItemFormComponent);
    fixture.componentRef.setInput('groups', groups);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const details = () => root.querySelector('details')!;
    return {
      fixture,
      root,
      details,
      toggleDetails: async () => {
        const toggled = new Promise((resolve) =>
          details().addEventListener('toggle', resolve, { once: true }),
        );
        root.querySelector('summary')!.click();
        await toggled;
        fixture.detectChanges();
      },
      enter: (selector: string, value: string) => {
        const input = root.querySelector<HTMLInputElement>(selector)!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      },
    };
  }

  it('shows every field without a Details section by default', async () => {
    const { root } = await render({});

    expect(root.querySelector('details')).toBeNull();
    expect(root.querySelector('app-poster-picker')).not.toBeNull();
    for (const id of ['type', 'groupId', 'isAdult', 'season', 'episode']) {
      expect(root.querySelector(`#${id}`)).not.toBeNull();
    }
  });

  it('opens Details for each new progress error and lets the user close it', async () => {
    const { details, toggleDetails, enter } = await render({ detailsCollapsible: true });
    expect(details().open).toBe(false);

    enter('#season', '1.5');
    expect(details().open).toBe(true);
    expect(details().querySelector('[role="alert"]')).not.toBeNull();

    await toggleDetails();
    expect(details().open).toBe(false);
    enter('#title', 'Still closed');
    expect(details().open).toBe(false);

    enter('#season', '2');
    expect(details().open).toBe(false);
    enter('#season', '2.5');
    expect(details().open).toBe(true);
  });

  it('shows that a poster is being saved only while Details is closed', async () => {
    const saved = new Subject<string>();
    vi.mocked(TestBed.inject(ImageStorageService).storeUrl).mockReturnValue(firstValueFrom(saved));
    const { fixture, root, toggleDetails } = await render({
      detailsCollapsible: true,
      suggestions: [{ ...suggestion, posterUrl: 'https://example.com/poster.jpg' }],
    });
    const status = () => root.querySelector('[role="status"]');
    expect(status()).toBeNull();

    suggestionButton(root).click();
    fixture.detectChanges();
    expect(status()?.textContent).toContain('Saving poster...');
    expect(root.querySelector('details')!.contains(status())).toBe(false);

    await toggleDetails();
    expect(status()).toBeNull();
    await toggleDetails();
    expect(status()).not.toBeNull();

    saved.next('image-1');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(status()).toBeNull();
    });
    expect(root.querySelector('details')!.open).toBe(false);
  });

  it('shows a thumbnail only for search results with a poster', async () => {
    const posterUrl = 'https://example.com/poster.jpg';
    const { fixture, root } = await render({ suggestions: [{ ...suggestion, posterUrl }] });
    expect(suggestionButton(root).querySelector('img')?.getAttribute('src')).toBe(posterUrl);

    fixture.componentRef.setInput('suggestions', [suggestion]);
    fixture.detectChanges();
    expect(suggestionButton(root).querySelector('img')).toBeNull();
  });

  it.each([
    { mode: 'show', isAdult: true, filter: '' },
    { mode: 'blur', isAdult: true, filter: 'blur(12px)' },
    { mode: 'hide', isAdult: true, filter: 'blur(12px)' },
    { mode: 'show', isAdult: false, filter: '' },
    { mode: 'blur', isAdult: false, filter: '' },
    { mode: 'hide', isAdult: false, filter: '' },
  ] as const)(
    'gives a thumbnail the filter "$filter" when adult is $isAdult and the setting is $mode',
    async ({ mode, isAdult, filter }) => {
      TestBed.inject(ProviderSettingsService).setAdultDisplayMode(mode);
      const { root } = await render({
        suggestions: [{ ...suggestion, isAdult, posterUrl: 'https://example.com/poster.jpg' }],
      });

      expect(suggestionButton(root).querySelector('img')!.style.filter).toBe(filter);
    },
  );
});
