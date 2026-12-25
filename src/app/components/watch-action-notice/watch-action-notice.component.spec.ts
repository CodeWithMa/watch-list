import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, vi } from 'vitest';
import { Item } from '../../models/item.model';
import { StorageService } from '../../services/storage.service';
import { replaceCollection } from '../../services/storage.test-utils';
import { WatchListService } from '../../services/watch-list.service';
import { HomeComponent } from '../home/home.component';
import { WatchActionNoticeComponent } from './watch-action-notice.component';

describe('Watch action acknowledgment and undo', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function setup(overrides: Partial<Item> = {}) {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() });
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const storage = TestBed.inject(StorageService);
    await storage.initialize();
    await replaceCollection(storage, {
      ...storage.getData(),
      items: {
        series: {
          id: 'series',
          title: 'Severance',
          type: 'series',
          groupId: 'ungrouped',
          status: 'in-progress',
          isAdult: false,
          createdAt: '2026-01-01',
          watchHistory: [],
          progress: { season: 1, episode: 2, seasons: [] },
          ...overrides,
        },
      },
    });
    const home = TestBed.createComponent(HomeComponent);
    const notice = TestBed.createComponent(WatchActionNoticeComponent);
    home.detectChanges();
    notice.detectChanges();
    await home.whenStable();
    const homeRoot = home.nativeElement as HTMLElement;
    const noticeRoot = notice.nativeElement as HTMLElement;
    const homeButton = (label: string) =>
      [...homeRoot.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === label,
      );
    const undoButton = () =>
      [...noticeRoot.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Undo',
      );
    const settled = async (expected: string) => {
      await vi.waitFor(() => {
        notice.detectChanges();
        expect(noticeRoot.textContent).toContain(expected);
      });
      home.detectChanges();
    };
    return { storage, home, notice, noticeRoot, homeRoot, homeButton, undoButton, settled };
  }

  it('names the episode, logs exactly one record, and undo restores history and next episode', async () => {
    const { storage, homeButton, undoButton, settled, homeRoot } = await setup();
    const original = storage.getData().items['series'];

    homeButton('Mark Watched')!.click();
    await settled('Severance: S1E2 logged');
    const logged = storage.getData().items['series'];
    expect(logged.watchHistory).toHaveLength(1);
    expect(logged.watchHistory[0]).toMatchObject({ season: 1, episode: 2 });
    expect(logged.progress?.episode).toBe(3);
    expect(homeRoot.textContent).toContain('S1E3');

    undoButton()!.click();
    await settled('Undone: Severance: S1E2 logged');
    expect(storage.getData().items['series']).toEqual(original);
    expect(homeRoot.textContent).not.toContain('S1E3');
    expect(undoButton()).toBeUndefined();

    const reloaded = TestBed.runInInjectionContext(() => new StorageService());
    await reloaded.initialize();
    expect(reloaded.getData().items['series']).toEqual(original);
  });

  it.each([
    ['Pause', 'Severance paused'],
    ['Drop', 'Severance dropped — watch history kept'],
  ])('acknowledges and undoes %s', async (label, message) => {
    const { storage, homeButton, undoButton, settled } = await setup();
    homeButton(label)!.click();
    await settled(message);
    undoButton()!.click();
    await settled('Undone:');
    expect(storage.getData().items['series'].status).toBe('in-progress');
  });

  it('undoes movie completion, returning it to the recommendation', async () => {
    const { storage, homeButton, undoButton, settled } = await setup({
      type: 'movie',
      progress: undefined,
    });
    homeButton('Mark Watched')!.click();
    await settled('Severance marked as watched');
    expect(homeButton('Mark Watched')).toBeUndefined();
    undoButton()!.click();
    await settled('Undone:');
    expect(homeButton('Mark Watched')).toBeDefined();
    expect(storage.getData().items['series'].watchHistory).toEqual([]);
    expect(storage.getData().items['series'].status).toBe('in-progress');
  });

  it('refuses to undo after the watch state changed elsewhere', async () => {
    const { storage, homeButton, undoButton, settled } = await setup();
    homeButton('Pause')!.click();
    await settled('Severance paused');
    await TestBed.inject(WatchListService).changeStatus('series', 'dropped');
    undoButton()!.click();
    await settled('can no longer be undone');
    expect(storage.getData().items['series'].status).toBe('dropped');
  });

  it('reports a failed undo, leaves the change in place, and keeps Undo for a retry', async () => {
    const { storage, homeButton, undoButton, settled } = await setup();
    homeButton('Pause')!.click();
    await settled('Severance paused');
    vi.spyOn(TestBed.inject(WatchListService), 'revertWatchChange').mockRejectedValueOnce(
      new Error('write failed'),
    );
    undoButton()!.click();
    await settled('Could not undo that action. Please try again.');
    expect(storage.getData().items['series'].status).toBe('paused');
    undoButton()!.click();
    await settled('Undone: Severance paused');
    expect(storage.getData().items['series'].status).toBe('in-progress');
  });

  it('moves focus to the main content when Undo is pressed from the keyboard', async () => {
    const main = document.body.appendChild(document.createElement('main'));
    main.id = 'main-content';
    main.tabIndex = -1;
    try {
      const { homeButton, undoButton, settled, notice } = await setup();
      homeButton('Pause')!.click();
      await settled('Severance paused');
      undoButton()!.focus();
      undoButton()!.click();
      await settled('Undone:');
      await notice.whenStable();
      expect(document.activeElement).toBe(main);
    } finally {
      main.remove();
    }
  });

  it('moves focus to the main content when Dismiss is pressed from the keyboard', async () => {
    const main = document.body.appendChild(document.createElement('main'));
    main.id = 'main-content';
    main.tabIndex = -1;
    try {
      const { homeButton, settled, notice, noticeRoot } = await setup();
      homeButton('Pause')!.click();
      await settled('Severance paused');
      const dismiss = noticeRoot.querySelector<HTMLButtonElement>(
        'button[aria-label="Dismiss message"]',
      )!;
      dismiss.focus();
      dismiss.click();
      await notice.whenStable();
      expect(document.activeElement).toBe(main);
    } finally {
      main.remove();
    }
  });

  describe('expiry', () => {
    async function shown() {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const context = await setup();
      context.homeButton('Pause')!.click();
      await context.settled('Severance paused');
      const host = context.noticeRoot;
      const hover = (inside: boolean) =>
        host.dispatchEvent(new MouseEvent(inside ? 'mouseenter' : 'mouseleave'));
      const dismissButton = () =>
        host.querySelector<HTMLButtonElement>('button[aria-label="Dismiss message"]')!;
      const visibleAfter = (ms: number) => {
        vi.advanceTimersByTime(ms);
        context.notice.detectChanges();
        return host.textContent!.includes('Severance paused');
      };
      return { ...context, hover, dismissButton, visibleAfter };
    }

    it('expires after ten seconds when left alone', async () => {
      const { visibleAfter } = await shown();
      expect(visibleAfter(9_000)).toBe(true);
      expect(visibleAfter(1_000)).toBe(false);
    });

    it('stays while focused after the pointer leaves, and expires once focus leaves too', async () => {
      const { hover, undoButton, visibleAfter } = await shown();
      hover(true);
      undoButton()!.focus();
      hover(false);
      expect(visibleAfter(60_000)).toBe(true);
      undoButton()!.blur();
      expect(visibleAfter(10_000)).toBe(false);
    });

    it('stays while hovered after focus leaves, and expires once the pointer leaves too', async () => {
      const { hover, undoButton, visibleAfter } = await shown();
      undoButton()!.focus();
      hover(true);
      undoButton()!.blur();
      expect(visibleAfter(60_000)).toBe(true);
      hover(false);
      expect(visibleAfter(10_000)).toBe(false);
    });

    it('expires after a keyboard Undo removes the focused button', async () => {
      const { undoButton, settled, notice, visibleAfter } = await shown();
      undoButton()!.focus();
      undoButton()!.click();
      await settled('Undone: Severance paused');
      await notice.whenStable();
      expect(visibleAfter(10_000)).toBe(false);
    });

    it('lets the next notice expire after a keyboard Dismiss removes the focused button', async () => {
      const { dismissButton, homeButton, settled, notice, noticeRoot } = await shown();
      dismissButton().focus();
      dismissButton().click();
      homeButton('Resume')!.click();
      await settled('Severance resumed');
      vi.advanceTimersByTime(10_000);
      notice.detectChanges();
      expect(noticeRoot.textContent).not.toContain('Severance resumed');
    });

    it('stays while focus moves between its buttons', async () => {
      const { undoButton, dismissButton, visibleAfter } = await shown();
      undoButton()!.focus();
      dismissButton().focus();
      expect(visibleAfter(60_000)).toBe(true);
    });
  });

  it('can be dismissed', async () => {
    const { noticeRoot, notice, homeButton, settled } = await setup();
    homeButton('Pause')!.click();
    await settled('Severance paused');
    noticeRoot.querySelector<HTMLButtonElement>('button[aria-label="Dismiss message"]')!.click();
    notice.detectChanges();
    expect(noticeRoot.textContent).not.toContain('Severance paused');
  });
});
