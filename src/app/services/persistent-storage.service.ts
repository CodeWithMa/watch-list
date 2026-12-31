import { Injectable, computed, signal } from '@angular/core';

type StorageProtection = 'protected' | 'not-protected' | 'unknown';

@Injectable({ providedIn: 'root' })
export class PersistentStorageService {
  private requested = false;
  private readonly granted = signal<boolean | undefined>(undefined);
  private readonly persisted = signal<boolean | undefined>(undefined);
  private readonly usageInBytes = signal<number | undefined>(undefined);
  readonly usage = this.usageInBytes.asReadonly();
  readonly protection = computed<StorageProtection>(() => {
    const isProtected = this.granted() ?? this.persisted();
    if (isProtected === undefined) return 'unknown';
    return isProtected ? 'protected' : 'not-protected';
  });

  async requestOnce() {
    if (this.requested) return;
    this.requested = true;
    this.granted.set(await askBrowser((storage) => storage.persist()));
    await this.refresh();
  }

  async refresh() {
    await Promise.all([
      askBrowser((storage) => storage.persisted()).then((persisted) =>
        this.persisted.set(persisted),
      ),
      askBrowser((storage) => storage.estimate()).then((estimate) =>
        this.usageInBytes.set(estimate?.usage),
      ),
    ]);
  }
}

async function askBrowser<T>(question: (storage: StorageManager) => Promise<T>) {
  try {
    return await question(navigator.storage);
  } catch {
    return undefined;
  }
}
