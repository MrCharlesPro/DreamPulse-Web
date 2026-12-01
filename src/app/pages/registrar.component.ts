import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DataService } from '../core/data.service';
import { ToastService } from '../core/toast.service';
import { buildTimestamps, fmtDay, fmtDur, fmtTime, friendlyError, hhmm, today, ymd } from '../core/util';

@Component({
  selector: 'app-registrar',
  imports: [FormsModule],
  template: `
  <div class="view">
    <div class="panel form-panel">
      <form (ngSubmit)="save()" novalidate>
        <h3>{{ data.editing() ? 'Editar noche' : 'Registra una noche' }}</h3>
        <p class="muted">{{ hint() }}</p>

        <div class="row3">
          <label class="field"><span>Día en que despertaste</span>
            <input name="date" type="date" [(ngModel)]="date" (ngModelChange)="tick()"></label>
          <label class="field"><span>Hora de dormir</span>
            <input name="bed" type="time" [(ngModel)]="bed" (ngModelChange)="tick()"></label>
          <label class="field"><span>Hora de despertar</span>
            <input name="wake" type="time" [(ngModel)]="wake" (ngModelChange)="tick()"></label>
        </div>
        <p class="duration-preview">{{ preview() }}</p>

        <fieldset class="field">
          <legend>¿Cómo dormiste?</legend>
          <div class="rating" role="radiogroup" aria-label="Calidad del sueño">
            @for (n of [1,2,3,4,5]; track n) {
              <label><input type="radio" name="quality" [value]="n" [(ngModel)]="quality"><span>{{ n }}</span></label>
            }
          </div>
          <small class="muted">1 = muy mal, 5 = excelente</small>
        </fieldset>

        <label class="field"><span>¿Cómo te sentiste al despertar?</span>
          <select name="mood" [(ngModel)]="mood">
            <option value="descansado">Descansado</option>
            <option value="normal">Normal</option>
            <option value="cansado">Cansado</option>
            <option value="irritable">Irritable</option>
          </select>
        </label>
        <label class="field"><span>Notas (opcional)</span>
          <textarea name="notes" rows="3" maxlength="500" placeholder="Café tarde, ejercicio, ruido…" [(ngModel)]="notes"></textarea>
        </label>

        <div class="actions">
          <button class="btn primary" type="submit" [disabled]="busy()">{{ data.editing() ? 'Guardar cambios' : 'Guardar noche' }}</button>
          @if (data.editing()) {
            <button class="btn ghost" type="button" (click)="cancel()">Cancelar edición</button>
          }
        </div>
      </form>
    </div>
  </div>`,
})
export class RegistrarComponent {
  data = inject(DataService);
  private toast = inject(ToastService);
  private router = inject(Router);

  date = ymd(today());
  bed = '22:30';
  wake = '06:30';
  quality = 3;
  mood = 'normal';
  notes = '';
  busy = signal(false);
  private version = signal(0);
  tick() { this.version.update(v => v + 1); }

  constructor() {
    effect(() => {
      const ed = this.data.editing();
      if (!this.data.loaded()) return;
      untracked(() => this.fill(ed));
    });
  }

  private fill(ed: ReturnType<DataService['editing']>) {
    const p = this.data.profile();
    this.date = ed ? ed.sleep_date : ymd(today());
    this.bed = ed ? fmtTime(ed.bedtime) : hhmm(p?.target_bedtime) || '22:30';
    this.wake = ed ? fmtTime(ed.wake_time) : hhmm(p?.target_wake) || '06:30';
    this.quality = ed?.quality ?? 3;
    this.mood = ed?.mood ?? 'normal';
    this.notes = ed?.notes ?? '';
    this.tick();
  }

  hint = computed(() => {
    this.version();
    const ed = this.data.editing();
    if (ed) return `Estás editando el registro del ${fmtDay(ed.sleep_date)}.`;
    const exists = this.data.logs().some(l => l.sleep_date === this.date);
    return exists ? 'Ya hay un registro de ese día: se va a reemplazar.' : 'Si ya existe una noche con ese día, se actualiza.';
  });

  preview = computed(() => {
    this.version();
    if (!this.date || !this.bed || !this.wake) return '';
    const t = buildTimestamps(this.date, this.bed, this.wake);
    return `Dormiste ${fmtDur(Math.round((t.wake.getTime() - t.bed.getTime()) / 60000))}`;
  });

  cancel() { this.data.editing.set(null); this.router.navigateByUrl('/historial'); }

  async save() {
    if (!this.date || !this.bed || !this.wake) { this.toast.show('Completa el día y las dos horas.', 'err'); return; }
    const t = buildTimestamps(this.date, this.bed, this.wake);
    const min = Math.round((t.wake.getTime() - t.bed.getTime()) / 60000);
    if (min < 30 || min > 1200) { this.toast.show('La duración debe estar entre 30 min y 20 h. Revisa las horas.', 'err'); return; }
    this.busy.set(true);
    try {
      const wasEditing = !!this.data.editing();
      await this.data.saveLog({
        sleep_date: this.date, bedtime: t.bedtime, wake_time: t.wake_time,
        quality: Number(this.quality), mood: this.mood, notes: this.notes.trim() || null,
      });
      this.data.editing.set(null);
      this.toast.show(wasEditing ? 'Cambios guardados' : 'Noche guardada');
      await this.router.navigateByUrl('/resumen');
    } catch (e) {
      this.toast.show(friendlyError(e), 'err');
    } finally {
      this.busy.set(false);
    }
  }
}
