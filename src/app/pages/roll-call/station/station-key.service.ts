import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'rollCallDeviceKey';

/**
 * The device key of the hall station this PC is registered as. Kept in
 * localStorage (not session storage) so it survives logouts and restarts:
 * it belongs to the PC, not to whoever is signed in.
 */
@Injectable({
  providedIn: 'root',
})
export class StationKeyService {
  private readonly key = signal<string | null>(this.read());

  readonly deviceKey = this.key.asReadonly();

  get(): string | null {
    return this.key();
  }

  set(deviceKey: string): void {
    const trimmed = deviceKey.trim();
    if (!trimmed) {
      this.clear();
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, trimmed);
    } catch {
      // Private mode or full storage: keep it for this tab only.
    }
    this.key.set(trimmed);
  }

  clear(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing stored to remove.
    }
    this.key.set(null);
  }

  private read(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }
}
