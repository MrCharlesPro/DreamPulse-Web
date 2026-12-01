import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { SupabaseService } from '../core/supabase.service';
import { friendlyError } from '../core/util';

@Component({
  selector: 'app-login',
  imports: [FormsModule],
  template: `
  <section class="auth">
    <div class="auth-art">
      <div class="brand big">
        <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="#a99bff"/><circle cx="18" cy="6" r="1.6" fill="#ffb48a"/></svg>
        <span>DreamPulse</span>
      </div>
      <h1>Lo que mides en tu app, aquí con más detalle.</h1>
      <p class="lead">Registra tus noches, revisa tu historial y mira las lecturas de tu reloj. Todo se sincroniza con tu cuenta.</p>
      <svg viewBox="0 0 300 175" class="arc demo" aria-hidden="true">
        <defs><linearGradient id="arcg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a99bff"/><stop offset="1" stop-color="#ffb48a"/></linearGradient></defs>
        <path d="M30 150 A120 120 0 0 1 270 150" class="arc-track"/>
        <path d="M30 150 A120 120 0 0 1 270 150" class="arc-fill" style="--fill:290;--len:377"/>
        <circle cx="238" cy="68" r="9" class="arc-dot"/>
      </svg>
    </div>

    <div class="auth-card">
      <div class="tabs" role="tablist">
        <button type="button" role="tab" [attr.aria-selected]="mode() === 'login'" (click)="setMode('login')">Entrar</button>
        <button type="button" role="tab" [attr.aria-selected]="mode() === 'signup'" (click)="setMode('signup')">Crear cuenta</button>
      </div>
      <form (ngSubmit)="submit()" novalidate>
        @if (mode() === 'signup') {
          <label class="field"><span>Tu nombre</span>
            <input name="name" type="text" autocomplete="name" placeholder="Carlos" [(ngModel)]="name"></label>
        }
        <label class="field"><span>Correo</span>
          <input name="email" type="email" autocomplete="email" placeholder="correo@ejemplo.com" [(ngModel)]="email"></label>
        <label class="field"><span>Contraseña</span>
          <input name="password" type="password" placeholder="Mínimo 6 caracteres" [(ngModel)]="password"
                 [attr.autocomplete]="mode() === 'signup' ? 'new-password' : 'current-password'"></label>
        <p class="msg" [class.err]="msgKind() === 'err'" [class.ok]="msgKind() === 'ok'" role="status" aria-live="polite">{{ msg() }}</p>
        <button class="btn primary wide" type="submit" [disabled]="busy()">{{ mode() === 'signup' ? 'Crear cuenta' : 'Entrar' }}</button>
      </form>
      <p class="fine">Usa el mismo correo y contraseña que en la app para ver tus datos en los dos lados.</p>
    </div>
  </section>`,
})
export class LoginComponent {
  private sb = inject(SupabaseService);
  private router = inject(Router);

  mode = signal<'login' | 'signup'>('login');
  msg = signal('');
  msgKind = signal<'ok' | 'err' | ''>('');
  busy = signal(false);
  email = '';
  password = '';
  name = '';

  setMode(m: 'login' | 'signup') { this.mode.set(m); this.msg.set(''); }

  async submit() {
    const email = this.email.trim();
    if (!email || !this.password) { this.msg.set('Escribe tu correo y contraseña.'); this.msgKind.set('err'); return; }
    this.busy.set(true); this.msg.set('');
    try {
      if (this.mode() === 'signup') {
        const { data, error } = await this.sb.signUp(email, this.password, this.name.trim() || email.split('@')[0]);
        if (error) throw error;
        if (!data.session) {
          this.msg.set('Cuenta creada. Revisa tu correo para confirmarla y después entra.');
          this.msgKind.set('ok');
          return;
        }
      } else {
        const { error } = await this.sb.signIn(email, this.password);
        if (error) throw error;
      }
      await this.router.navigateByUrl('/resumen');
    } catch (e) {
      this.msg.set(friendlyError(e)); this.msgKind.set('err');
    } finally {
      this.busy.set(false);
    }
  }
}
