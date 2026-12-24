import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, defer, forkJoin, map, of, switchMap, timeout } from 'rxjs';
import { HASH_HEIGHT, HASH_WIDTH, hashPoster, isSamePoster } from '../domain/poster-hash';
import { DetailCandidate } from '../models/suggestion.model';
import { ImageStorageService } from './image-storage.service';
import { RequestLane } from './request-lane';

const MAX_CONCURRENT_DOWNLOADS = 4;
const DOWNLOAD_TIMEOUT_MS = 10_000;

@Injectable({ providedIn: 'root' })
export class PosterComparisonService {
  private readonly http = inject(HttpClient);
  private readonly images = inject(ImageStorageService);
  private readonly downloads = new RequestLane(MAX_CONCURRENT_DOWNLOADS);

  findSamePoster(posterId: string, candidates: DetailCandidate[]): Observable<DetailCandidate[]> {
    return defer(() => this.hashSaved(posterId)).pipe(
      catchError(() => of(null)),
      switchMap((saved) =>
        saved
          ? forkJoin(
              candidates.map(({ posterUrl }) =>
                posterUrl ? this.hashRemote(posterUrl) : of(null),
              ),
            ).pipe(
              map((hashes) =>
                candidates.filter((_, index) => {
                  const hash = hashes[index];
                  return hash && isSamePoster(saved, hash);
                }),
              ),
            )
          : of([]),
      ),
    );
  }

  private async hashSaved(posterId: string) {
    const image = await this.images.get(posterId);
    return image ? hashImage(image.blob) : null;
  }

  private hashRemote(url: string) {
    return this.downloads.run(
      this.http.get(url, { responseType: 'blob' }).pipe(
        switchMap(hashImage),
        timeout(DOWNLOAD_TIMEOUT_MS),
        catchError(() => of(null)),
      ),
    );
  }
}

async function hashImage(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    const context = new OffscreenCanvas(HASH_WIDTH, HASH_HEIGHT).getContext('2d', {
      willReadFrequently: true,
    });
    if (!context) return null;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, HASH_WIDTH, HASH_HEIGHT);
    return hashPoster(context.getImageData(0, 0, HASH_WIDTH, HASH_HEIGHT).data);
  } finally {
    bitmap.close();
  }
}
