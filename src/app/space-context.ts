import { Injectable, signal } from '@angular/core';

const KEY = 'finanzas.space';

function stored(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

/** Espacio compartido activo; null indica la cuenta personal. */
@Injectable({ providedIn: 'root' })
export class SpaceContext {
  readonly id = signal<string | null>(stored());

  select(id: string | null): void {
    this.id.set(id);
    try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ }
  }
}
