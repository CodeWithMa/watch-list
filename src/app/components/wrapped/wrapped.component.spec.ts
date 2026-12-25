import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { routes } from '../../app.routes';
import { Item } from '../../models/item.model';
import { ImageStorageService } from '../../services/image-storage.service';
import {
  AdultDisplayMode,
  ProviderSettingsService,
} from '../../services/provider-settings.service';
import { WatchListService } from '../../services/watch-list.service';

function show(id: string, dates: Date[], overrides: Partial<Item> = {}): Item {
  return {
    id,
    type: 'series',
    status: 'in-progress',
    title: `Show ${id}`,
    groupId: 'ungrouped',
    createdAt: '2024-01-01',
    isAdult: false,
    watchHistory: dates.map((date, index) => ({
      date: date.toISOString(),
      season: 1,
      episode: index + 1,
    })),
    ...overrides,
  };
}

function movie(id: string, dates: Date[]) {
  const watchHistory = dates.map((date) => ({ date: date.toISOString() }));
  return show(id, [], { type: 'movie', title: `Movie ${id}`, watchHistory });
}

function repeat(count: number, date: Date) {
  return Array.from({ length: count }, () => date);
}

const details = { source: 'tmdb' as const, id: 1, runtimeMinutes: 60, genres: ['Sci-Fi'] };

async function open(url: string, items: Item[], adultMode: AdultDisplayMode = 'blur') {
  const collection = signal(items);
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: WatchListService, useValue: { items: collection, history: signal([]) } },
      {
        provide: ImageStorageService,
        useValue: {
          version: signal(0),
          getUrl: (id?: string) => Promise.resolve(id ? `blob:${id}` : null),
        },
      },
    ],
  });
  TestBed.inject(ProviderSettingsService).setAdultDisplayMode(adultMode);
  const harness = await RouterTestingHarness.create(url);
  const root = harness.fixture.nativeElement as HTMLElement;
  const text = (element: Element | null | undefined) =>
    element?.textContent?.replace(/\s+/g, ' ').trim();
  const cardText = (card: HTMLElement) =>
    [...card.querySelectorAll('p, li, [role=img]')].map(text).join(' ');
  const cards = () => [...root.querySelectorAll<HTMLElement>('app-wrapped-card')];
  const link = (name: string) => [...root.querySelectorAll('a')].find((a) => text(a) === name);
  const button = (name: string) =>
    [...root.querySelectorAll('button')].find((candidate) => text(candidate) === name);
  return {
    root,
    async change(next: Item[]) {
      collection.set(next);
      await harness.fixture.whenStable();
    },
    button,
    link,
    page: () => text(root),
    cards: () => cards().map(cardText),
    reachable: () => cards().flatMap((card, index) => (card.inert ? [] : [index])),
    position: () => text(root.querySelector('[aria-live]')),
    async click(name: string) {
      const target = button(name) ?? link(name);
      if (!target) throw new Error(`No button or link "${name}"`);
      target.click();
      await harness.fixture.whenStable();
    },
    async press(init: KeyboardEventInit) {
      const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      await harness.fixture.whenStable();
    },
  };
}

const watched = show('a', [new Date(2025, 0, 1), new Date(2025, 0, 2)]);
const older = show('b', [new Date(2024, 4, 5)]);

describe('WrappedComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 6, 1) });
    Element.prototype.scrollTo = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('leads through the cards one at a time and ends with everything on one page', async () => {
    const view = await open('/stats/wrapped/2025', [watched]);

    expect(view.cards()).toHaveLength(4);
    expect(view.position()).toBe('1 of 4');
    expect(view.reachable()).toEqual([0]);
    expect(view.button('Back')?.disabled).toBe(true);

    await view.click('Next');
    await view.click('Next');
    expect(view.position()).toBe('3 of 4');
    expect(view.reachable()).toEqual([2]);

    await view.click('Next');
    expect(view.button('Next')).toBeUndefined();

    const cards = view.cards();
    await view.click('See everything');
    expect(view.cards()).toEqual(cards);
    expect(view.reachable()).toEqual([0, 1, 2, 3]);
    expect(view.position()).toBeUndefined();
    expect(document.activeElement?.textContent).toBe('Wrapped');
  });

  it('can be skipped and played again from the first card', async () => {
    const view = await open('/stats/wrapped/2025', [watched]);

    await view.click('Next');
    await view.click('Skip to overview');
    expect(view.reachable()).toHaveLength(4);

    await view.click('Play again');
    expect(view.position()).toBe('1 of 4');
    expect(view.reachable()).toEqual([0]);
    expect(document.activeElement?.textContent).toBe('Wrapped');
  });

  it('turns cards with the arrow keys, but leaves browser shortcuts alone', async () => {
    const view = await open('/stats/wrapped/2025', [watched]);

    await view.press({ key: 'ArrowRight' });
    await view.press({ key: 'ArrowRight' });
    await view.press({ key: 'ArrowLeft' });
    expect(view.position()).toBe('2 of 4');

    await view.press({ key: 'ArrowLeft', altKey: true });
    expect(view.position()).toBe('2 of 4');
  });

  it('keeps its place when the collection changes', async () => {
    const view = await open('/stats/wrapped/2025', [watched]);
    const added = show('c', [new Date(2025, 0, 3)]);

    await view.click('Next');
    await view.change([watched, added]);
    expect(view.position()).toBe('2 of 4');

    await view.click('Skip to overview');
    await view.change([watched]);
    expect(view.reachable()).toHaveLength(4);
    expect(view.cards()[0]).toMatch(/^Your 2025 2 2 episodes/);
  });

  it('stays on the last card when a change leaves fewer cards', async () => {
    const view = await open('/stats/wrapped/2025', [watched]);
    await view.click('Next');
    await view.click('Next');
    await view.click('Next');

    await view.change([movie('m', [new Date(2025, 0, 1)])]);
    expect(view.position()).toBe('3 of 3');
    expect(view.reachable()).toEqual([2]);
  });

  it('follows a swipe once the scrolling has stopped', async () => {
    const view = await open('/stats/wrapped/2025', [watched]);
    const scroller = view.root.querySelector('app-wrapped-card')?.parentElement;
    if (!scroller) throw new Error('No cards');
    Object.defineProperty(scroller, 'clientWidth', { value: 400 });

    scroller.scrollLeft = 790;
    scroller.dispatchEvent(new Event('scroll'));
    expect(view.position()).toBe('1 of 4');
    await vi.waitFor(() => expect(view.position()).toBe('3 of 4'));
    expect(view.reachable()).toEqual([2]);
  });

  it('opens other years at the first card', async () => {
    const view = await open('/stats/wrapped/2025', [watched, older]);

    await view.click('Skip to overview');
    await view.click('2024');

    expect(TestBed.inject(Router).url).toBe('/stats/wrapped/2024');
    expect(view.position()).toBe('1 of 4');
    expect(view.cards()[0]).toContain('Your 2024');
    expect(view.link('2024')?.getAttribute('aria-current')).toBe('page');
  });

  it.each(['2023', 'soon'])('explains that there is nothing for %s', async (year) => {
    const view = await open(`/stats/wrapped/${year}`, [watched]);

    expect(view.page()).toContain('Nothing watched in this year.');
    expect(view.cards()).toEqual([]);
    expect(view.link('Go to stats')?.getAttribute('href')).toBe('/stats');
  });

  it('shows all cards when there is data for them', async () => {
    const nights = Array.from({ length: 30 }, (_, day) => new Date(2025, 0, 1 + day * 2, 23));
    const view = await open('/stats/wrapped/2025', [
      show('a', [], {
        details,
        watchHistory: nights.map((date, index) => ({
          date: date.toISOString(),
          season: 2,
          episode: index + 1,
          recommendedId: 'a',
        })),
      }),
      movie('m', [new Date(2025, 5, 1)]),
    ]);

    expect(view.cards()).toEqual([
      expect.stringMatching(/^Your 2025 31 30 episodes and 1 movie/),
      'You watched for about 30 hours. That is more than 1 full day. 1 watched title has no runtime and is not counted.',
      'Your top show Show a 30 episodes, more than any other title',
      expect.stringMatching(
        /^Mostly sci-fi 1 watched title has no runtime and is not counted. Sci-Fi ?30 h$/,
      ),
      'Your biggest day Sunday, June 1 1 movie, Movie m',
      'Then, silence 92 days without watching anything, between February 28 and June 1',
      'You followed 100% of the recommendations. The app knows you well.',
      'It started with Show a January 1, season 2, episode 1 and it ended with Movie m June 1',
      'In 2025 you were a Nocturnal Loyalist One series at a time, and it gets your full attention. 100% between 22:00 and 05:00 · 1 series in a typical week',
    ]);
    expect(view.root.querySelector('[role=img]')?.getAttribute('aria-label')).toBe(
      'Watches per month: January 16, February 14, June 1',
    );
  });

  it.each([
    [2026, 'Your 2026 so far', 'and most recently you watched', 'Your only watch so far'],
    [2025, 'Your 2025', 'and it ended with', 'Your only watch'],
  ])('words the year %i', async (year, label, latest, only) => {
    const url = `/stats/wrapped/${year}`;
    const dates = [new Date(year, 0, 1), new Date(year, 0, 2)];
    const several = await open(url, [show('a', dates)]);
    expect(several.cards()[0]).toMatch(new RegExp(`^${label} 2 `));
    expect(several.cards().at(-1)).toContain(latest);

    TestBed.resetTestingModule();
    const single = await open(url, [show('a', dates.slice(0, 1))]);
    expect(single.cards()[0]).toMatch(new RegExp(`^${label} 1 1 episode`));
    expect(single.cards().at(-1)).toBe(`${only} Show a January 1, episode 1`);
  });

  it('shows no episode for a title that was changed into a movie', async () => {
    const changed = show('a', [new Date(2025, 0, 1)], { type: 'movie' });
    const view = await open('/stats/wrapped/2025', [changed]);

    expect(view.cards()[0]).toMatch(/^Your 2025 1 1 movie/);
    expect(view.cards().at(-1)).toBe('Your only watch Show a January 1');
  });

  it.each([
    ['one title', [show('a', repeat(3, new Date(2025, 2, 1)))], '3 episodes of Show a'],
    [
      'several shows',
      [show('a', repeat(3, new Date(2025, 2, 1))), show('b', [new Date(2025, 2, 1)])],
      '4 episodes, 3 of them Show a',
    ],
    [
      'one episode each',
      [show('a', [new Date(2025, 2, 1, 9)]), show('b', [new Date(2025, 2, 1, 8)])],
      '2 episodes, including 1 episode of Show a',
    ],
    ['a movie seen twice', [movie('m', repeat(2, new Date(2025, 2, 1)))], 'Movie m 2 times'],
    [
      'movies',
      [movie('m', [new Date(2025, 2, 1, 9)]), movie('n', [new Date(2025, 2, 1, 8)])],
      '2 movies, including Movie m',
    ],
    [
      'a mix',
      [show('a', repeat(2, new Date(2025, 2, 1))), movie('m', [new Date(2025, 2, 1)])],
      '2 episodes and 1 movie, including 2 episodes of Show a',
    ],
  ])('words the biggest day with %s', async (_, items, expected) => {
    const view = await open('/stats/wrapped/2025', items);

    expect(view.cards()).toContain(`Your biggest day Saturday, March 1 ${expected}`);
  });

  it.each([
    [1, '1 minute.'],
    [24, '24 minutes.'],
    [60, '1 hour.'],
    [23 * 60, '23 hours.'],
    [24 * 60, '24 hours. That is 1 full day.'],
    [214 * 60, '214 hours. That is almost 9 full days.'],
    [220 * 60, '220 hours. That is more than 9 full days.'],
  ])('words %i minutes of watching', async (runtimeMinutes, expected) => {
    const view = await open('/stats/wrapped/2025', [
      show('a', [new Date(2025, 0, 1)], { details: { ...details, runtimeMinutes } }),
    ]);

    expect(view.cards()[1]).toBe(`You watched for about ${expected}`);
  });

  describe('adult titles', () => {
    const adult = show('x', [new Date(2025, 0, 3), new Date(2024, 0, 3)], {
      isAdult: true,
      posterId: 'poster',
    });
    const posterOf = (root: HTMLElement) => root.querySelector<HTMLImageElement>('img');

    it('are left out of everything when hidden', async () => {
      const view = await open(
        '/stats/wrapped/2025',
        [adult, movie('m', [new Date(2025, 0, 1)])],
        'hide',
      );

      expect(view.cards()[0]).toMatch(/^Your 2025 1 1 movie/);
      expect(view.page()).not.toContain('Show x');
      expect(view.link('2024')).toBeUndefined();
    });

    it('do not count as ignored recommendations when hidden', async () => {
      const recommended = ['a', 'x', 'x'];
      const visible = show('a', [], {
        watchHistory: recommended.map((recommendedId, index) => ({
          date: new Date(2025, 0, 1 + index * 2).toISOString(),
          recommendedId,
        })),
      });
      const card = (rate: number) => expect.stringMatching(`^You followed ${rate}%`);

      const hidden = await open('/stats/wrapped/2025', [visible, adult], 'hide');
      expect(hidden.cards()).toContainEqual(card(100));

      TestBed.resetTestingModule();
      const shown = await open('/stats/wrapped/2025', [visible, adult], 'show');
      expect(shown.cards()).toContainEqual(card(33));
    });

    it('count and blur only the poster until it is revealed', async () => {
      const view = await open('/stats/wrapped/2025', [adult], 'blur');
      await vi.waitFor(() => expect(posterOf(view.root)?.style.filter).toBe('blur(12px)'));

      expect(view.page()).toContain('Show x');
      view.root.querySelector<HTMLElement>('[aria-label="Reveal adult poster"]')?.click();
      await vi.waitFor(() => expect(posterOf(view.root)?.style.filter).toBe(''));
    });

    it('blur the poster of another title after one was revealed', async () => {
      const other = show('y', [new Date(2024, 0, 1)], { isAdult: true, posterId: 'other' });
      const onlyThisYear = { ...adult, watchHistory: adult.watchHistory.slice(0, 1) };
      const view = await open('/stats/wrapped/2025', [onlyThisYear, other], 'blur');
      const reveal = () =>
        view.root.querySelector<HTMLElement>('[aria-label="Reveal adult poster"]');
      await vi.waitFor(() => expect(reveal()).not.toBeNull());
      reveal()?.click();
      await vi.waitFor(() => expect(posterOf(view.root)?.style.filter).toBe(''));

      await view.click('2024');
      await vi.waitFor(() => expect(posterOf(view.root)?.src).toBe('blob:other'));
      expect(posterOf(view.root)?.style.filter).toBe('blur(12px)');
    });

    it('look like any other title when shown', async () => {
      const view = await open('/stats/wrapped/2025', [adult], 'show');
      await vi.waitFor(() => expect(posterOf(view.root)?.src).toBe('blob:poster'));

      expect(posterOf(view.root)?.style.filter).toBe('');
      expect(view.root.querySelector('[aria-label="Reveal adult poster"]')).toBeNull();
    });
  });

  it.each([
    [[new Date(2026, 0, 1), new Date(2025, 0, 1)], 'Your 2026 so far', '/stats/wrapped/2026'],
    [[new Date(2025, 0, 1), new Date(2024, 0, 1)], 'Your 2025', '/stats/wrapped/2025'],
  ])('is linked from the stats page %#', async (dates, label, href) => {
    const view = await open('/stats', [show('a', dates)]);

    expect(view.link(label)?.getAttribute('href')).toBe(href);
  });

  it('is not linked from the stats page without visible watches', async () => {
    const adult = show('x', [new Date(2025, 0, 1)], { isAdult: true });
    const view = await open('/stats', [adult], 'hide');

    expect(view.root.querySelector('a[href^="/stats/wrapped"]')).toBeNull();
  });
});
