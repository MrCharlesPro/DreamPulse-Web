import { Component, effect, inject, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DataService } from '../core/data.service';
import { SupabaseService } from '../core/supabase.service';
import { ToastService } from '../core/toast.service';
import { friendlyError, hhmm } from '../core/util';

@Component({
  selector: 'app-metas',
  imports: [FormsModule],
  template: `
  <div class="view">
    <div class="panel form-panel">
      <form (ngSubmit)="save()" novalidate>
        <h3>Tu meta de sueño</h3>
        <label class="field"><span>Tu nombre</span>
          <input name="name" type="text" maxlength="40" [(ngModel)]="name"></label>
        <div class="row3">
          <label class="field"><span>Horas por noche</span>
            <input name="hours" type="number" min="3" max="14" step="0.5" [(ngModel)]="hours"></label>
          <label class="field"><span>Dormir a las</span>
            <input name="bed" type="time" [(ngModel)]="bed"></label>
          <label class="field"><span>Despertar a las</span>
            <input name="wake" type="time" [(ngModel)]="wake"></label>
        </div>
        <div class="actions">
          <button class="btn primary" type="submit">Guardar meta</button>
          <button class="btn ghost danger" type="button" (click)="logout()">Cerrar sesión</button>
        </div>
      </form>
    </div>
  </div>`,
})
export class MetasComponent {
  private data = inject(DataService);
  private auth = inject(SupabaseService);
  private toast = inject(ToastService);

  name = '';
  hours = 8;
  bed = '22:30';
  wake = '06:30';

  constructor() {
    effect(() => {
      if (!this.data.loaded()) return;
      untracked(() => {
        const p = this.data.profile();
        if (!p) return;
        this.name = p.display_name ?? '';
        this.hours = Number(p.goal_hours);
        this.bed = hhmm(p.target_bedtime);
        this.wake = hhmm(p.target_wake);
      });
    });
  }

  async save() {
    const h = Number(this.hours);
    if (!(h >= 3 && h <= 14)) { this.toast.show('Las horas deben estar entre 3 y 14.', 'err'); return; }
    try {
      await this.data.saveProfile({
        display_name: this.name.trim() || null, goal_hours: h, target_bedtime: this.bed, target_wake: this.wake,
      });
      this.toast.show('Meta guardada');
    } catch (e) { this.toast.show(friendlyError(e), 'err'); }
  }

  async logout() { await this.auth.signOut(); }
}
