import { Component, OnDestroy, OnInit, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { DataService } from '../core/data.service';
import { SupabaseService } from '../core/supabase.service';

const TITLES: Record<string, string> = {
  resumen: 'Resumen', registrar: 'Registrar una noche', historial: 'Historial',
  reloj: 'Tu reloj', metas: 'Metas', consejos: 'Consejos',
};

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
  <div class="shell">
    <aside class="rail">
      <div class="brand">
        <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="#a99bff"/><circle cx="18" cy="6" r="1.6" fill="#ffb48a"/></svg>
        <span>DreamPulse</span>
      </div>
      <nav class="nav" aria-label="Secciones">
        <a routerLink="/resumen" routerLinkActive ariaCurrentWhenActive="page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12l9-8 9 8M5 10v10h14V10"/></svg><span>Resumen</span></a>
        <a routerLink="/registrar" routerLinkActive ariaCurrentWhenActive="page"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg><span>Registrar</span></a>
        <a routerLink="/historial" routerLinkActive ariaCurrentWhenActive="page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg><span>Historial</span></a>
        <a routerLink="/reloj" routerLinkActive ariaCurrentWhenActive="page"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="6" width="10" height="12" rx="3"/><path d="M9 6l1-3h4l1 3M9 18l1 3h4l1-3"/></svg><span>Reloj</span></a>
        <a routerLink="/metas" routerLinkActive ariaCurrentWhenActive="page"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg><span>Metas</span></a>
        <a routerLink="/consejos" routerLinkActive ariaCurrentWhenActive="page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/></svg><span>Consejos</span></a>
      </nav>
      <div class="me">
        <div class="me-name">{{ data.profile()?.display_name || '—' }}</div>
        <div class="me-mail">{{ auth.user()?.email }}</div>
        <button class="btn ghost small" (click)="logout()">Cerrar sesión</button>
      </div>
    </aside>
    <main>
      <header class="top">
        <h2>{{ title() }}</h2>
        <p class="muted">{{ todayLabel }}</p>
      </header>
      @if (data.offlineNotice(); as notice) {
        <div class="offline-notice" role="status" aria-live="polite">{{ notice }}</div>
      }
      <router-outlet />
    </main>
  </div>`,
})
export class ShellComponent implements OnInit, OnDestroy {
  data = inject(DataService);
  auth = inject(SupabaseService);
  private router = inject(Router);

  private url = toSignal(
    this.router.events.pipe(filter(e => e instanceof NavigationEnd), map(() => this.router.url), startWith(this.router.url)),
    { initialValue: this.router.url },
  );
  title = computed(() => TITLES[this.url().replace(/^\//, '').split(/[/?#]/)[0]] ?? 'DreamPulse');
  todayLabel = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });

  ngOnInit() { this.data.start(); }
  ngOnDestroy() { this.data.stop(); }
  async logout() { await this.auth.signOut(); }
}
