import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data.service';
import { ToastService } from '../core/toast.service';
import {
  MOOD_LABEL, SOURCE_LABEL, SleepLog, fmtDay, fmtDur, fmtTime, friendlyError, score, today, ymd,
} from '../core/util';

@Component({
  selector: 'app-historial',
  imports: [FormsModule, RouterLink],
  template: `
  <div class="view">
    <div class="toolbar">
      <label class="inline">Mostrar
        <select name="range" [ngModel]="range()" (ngModelChange)="range.set(+$event)">
          <option [value]="7">últimos 7 días</option>
          <option [value]="30">últimos 30 días</option>
          <option [value]="90">últimos 90 días</option>
          <option [value]="0">todo</option>
        </select>
      </label>
      <button class="btn ghost small" (click)="csv()">Descargar CSV</button>
    </div>

    <div class="panel table-panel">
      @if (rows().length) {
        <div class="table-wrap">
          <table>
            <thead><tr><th>Día</th><th>Dormir</th><th>Despertar</th><th>Duración</th><th>Calidad</th><th>Puntaje</th><th>Origen</th><th></th></tr></thead>
            <tbody>
              @for (l of rows(); track l.id) {
                <tr>
                  <td>{{ day(l.sleep_date) }}</td>
                  <td>{{ time(l.bedtime) }}</td>
                  <td>{{ time(l.wake_time) }}</td>
                  <td>{{ dur(l.duration_minutes) }}</td>
                  <td>{{ l.quality ? l.quality + '/5' : '—' }}</td>
                  <td>{{ score(l) }}</td>
                  <td><span class="tag" [class]="'tag ' + l.source">{{ source(l.source) }}</span></td>
                  <td class="act">
                    <button class="link" (click)="edit(l)">Editar</button>
                    <button class="link del" (click)="remove(l)">Borrar</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <div class="empty">
          <h3>Sin registros en este periodo</h3>
          <p>Registra una noche o cambia el filtro.</p>
          <a class="btn primary" routerLink="/registrar">Registrar una noche</a>
        </div>
      }
    </div>
  </div>`,
})
export class HistorialComponent {
  data = inject(DataService);
  private toast = inject(ToastService);
  private router = inject(Router);

  range = signal(30);
  rows = computed(() => {
    const days = this.range(), logs = this.data.logs();
    if (!days) return logs;
    const from = ymd(new Date(today().getTime() - (days - 1) * 864e5));
    return logs.filter(l => l.sleep_date >= from);
  });

  day = fmtDay;
  time = fmtTime;
  dur = fmtDur;
  score = (l: SleepLog) => score(l, this.data.goalMin());
  source = (s: string) => SOURCE_LABEL[s] ?? s;

  edit(l: SleepLog) { this.data.editing.set(l); this.router.navigateByUrl('/registrar'); }

  async remove(l: SleepLog) {
    if (!confirm(`¿Borrar la noche del ${fmtDay(l.sleep_date)}?`)) return;
    try { await this.data.deleteLog(l.id); this.toast.show('Noche borrada'); }
    catch (e) { this.toast.show(friendlyError(e), 'err'); }
  }

  csv() {
    const rows = this.rows();
    if (!rows.length) { this.toast.show('No hay datos para descargar.', 'err'); return; }
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Fecha', 'Hora de dormir', 'Hora de despertar', 'Duración (min)', 'Calidad', 'Ánimo', 'Notas', 'Origen'];
    const body = rows.map(l => [
      l.sleep_date, fmtTime(l.bedtime), fmtTime(l.wake_time), l.duration_minutes, l.quality ?? '',
      MOOD_LABEL[l.mood ?? ''] ?? '', l.notes ?? '', SOURCE_LABEL[l.source] ?? l.source,
    ].map(q).join(','));
    const blob = new Blob(['\ufeff' + [head.map(q).join(','), ...body].join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dreampulse-${ymd(today())}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
