import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly msg = signal<{ text: string; kind: 'ok' | 'err' } | null>(null);
  private t?: ReturnType<typeof setTimeout>;

  show(text: string, kind: 'ok' | 'err' = 'ok') {
    this.msg.set({ text, kind });
    clearTimeout(this.t);
    this.t = setTimeout(() => this.msg.set(null), 3400);
  }
}
