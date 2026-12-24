import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import {
  EMPTY,
  Observable,
  ReplaySubject,
  Subject,
  catchError,
  concat,
  defer,
  mergeMap,
  switchMap,
  takeUntil,
  tap,
  throwError,
  timer,
} from 'rxjs';

const NEXT_TURN = timer(0);
const DEFAULT_RETRY_AFTER_MS = 60_000;

export class RequestLane {
  private readonly jobs = new Subject<Observable<unknown>>();
  private readonly limited = signal(false);
  private nextRequestAt = 0;

  readonly rateLimited = this.limited.asReadonly();

  constructor(
    maxConcurrent: number,
    private readonly gapMs = 0,
  ) {
    this.jobs.pipe(mergeMap((job) => concat(job, NEXT_TURN), maxConcurrent)).subscribe();
  }

  run<T>(request: Observable<T>, cost = 1) {
    return new Observable<T>((subscriber) => {
      const cancelled = new ReplaySubject<void>(1);
      this.jobs.next(
        this.send(request, cost, true).pipe(
          takeUntil(cancelled),
          tap(subscriber),
          catchError(() => EMPTY),
        ),
      );
      return () => cancelled.next();
    });
  }

  private send<T>(request: Observable<T>, cost: number, retryWhenLimited: boolean): Observable<T> {
    return this.waitForTurn(request, cost).pipe(
      catchError((error: unknown) => {
        if (!(error instanceof HttpErrorResponse) || error.status !== 429) {
          return throwError(() => error);
        }
        this.nextRequestAt = Math.max(
          this.nextRequestAt,
          Date.now() + Math.max(retryAfterMs(error), this.gapMs),
        );
        this.limited.set(true);
        return retryWhenLimited ? this.send(request, cost, false) : throwError(() => error);
      }),
    );
  }

  private waitForTurn<T>(request: Observable<T>, cost: number): Observable<T> {
    return defer(() => {
      const waitMs = this.nextRequestAt - Date.now();
      if (waitMs > 0) return timer(waitMs).pipe(switchMap(() => this.waitForTurn(request, cost)));
      this.nextRequestAt = Date.now() + this.gapMs * cost;
      this.limited.set(false);
      return request;
    });
  }
}

function retryAfterMs({ headers }: HttpErrorResponse) {
  const seconds = headers.get('Retry-After')?.trim() ?? '';
  return /^\d{1,5}$/.test(seconds) ? Number(seconds) * 1000 : DEFAULT_RETRY_AFTER_MS;
}
