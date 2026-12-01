import { Component, DestroyRef, ElementRef, computed, effect, inject, viewChild } from '@angular/core';
import { Chart } from '../core/chart';
import { DataService } from '../core/data.service';
import { ToastService } from '../core/toast.service';
import { fmtTime, friendlyError, timeAgo } from '../core/util';

@Component({
  selector: 'app-reloj',
  template: `
  <div class="view">
    <div class="panel">
      @if (info(); as i) {
        <div class="stats dev-grid" style="padding:0">
          <div class="stat"><b>{{ i.last ?? '—' }} <small style="font-size:.9rem">lpm</small></b><span>Última lectura, {{ i.ago }}</span></div>
          <div class="stat"><b>{{ i.avg }}</b><span>Promedio reciente</span></div>
          <div class="stat"><b>{{ i.range }}</b><span>Mínimo y máximo</span></div>
          <div class="stat"><b>{{ i.spo2 }}</b><span>{{ i.device }}</span></div>
        </div>
      } @else {
        <div class="empty">
          <h3>Aún no hay lecturas de tu reloj</h3>
          <p>Cuando tu app sincronice el wearable, el ritmo cardiaco aparece aquí. Puedes probar con una lectura de ejemplo.</p>
        </div>
      }
    </div>
    <div class="panel">
      <h3>Ritmo cardiaco reciente</h3>
      <div class="chart-box"><canvas #cv aria-label="Ritmo cardiaco"></canvas></div>
      <div class="actions"><button class="btn ghost small" (click)="fake()">Enviar lectura de prueba</button></div>
    </div>
  </div>`,
})
export class RelojComponent {
  private data = inject(DataService);
  private toast = inject(ToastService);
  private cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private chart?: Chart;

  info = computed(() => {
    const rs = this.data.readings();
    if (!rs.length) return null;
    const hr = rs.map(r => r.heart_rate).filter((x): x is number => !!x);
    const last = rs[0];
    return {
      last: last.heart_rate,
      ago: timeAgo(last.recorded_at),
      avg: hr.length ? String(Math.round(hr.reduce((a, b) => a + b, 0) / hr.length)) : '—',
      range: hr.length ? `${Math.min(...hr)}–${Math.max(...hr)}` : '—',
      spo2: last.spo2 ? last.spo2 + '%' : '—',
      device: last.device_name || 'Dispositivo sin nombre',
    };
  });

  constructor() {
    effect(() => {
      const c = this.cv(), rs = this.data.readings();
      if (!c) return;
      const pts = rs.slice(0, 60).reverse().filter(r => r.heart_rate);
      this.chart?.destroy();
      this.chart = new Chart(c.nativeElement, {
        type: 'line',
        data: {
          labels: pts.map(r => fmtTime(r.recorded_at)),
          datasets: [{
            label: 'lpm', data: pts.map(r => r.heart_rate), borderColor: '#ffb48a',
            backgroundColor: 'rgba(255,180,138,.15)', fill: true, tension: .35, pointRadius: 2, borderWidth: 2,
          }],
        },
        options: {
          responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
          scales: {
            y: { suggestedMin: 40, suggestedMax: 100, grid: { color: 'rgba(190,200,255,.08)' } },
            x: { grid: { display: false }, ticks: { maxTicksLimit: 8 } },
          },
        },
      });
    });
    inject(DestroyRef).onDestroy(() => this.chart?.destroy());
  }

  async fake() {
    try { await this.data.addTestReading(); this.toast.show('Lectura de prueba enviada'); }
    catch (e) { this.toast.show(friendlyError(e), 'err'); }
  }
}
