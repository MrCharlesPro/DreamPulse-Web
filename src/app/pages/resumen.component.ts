import { Component, DestroyRef, ElementRef, computed, effect, inject, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Chart } from '../core/chart';
import { DataService } from '../core/data.service';
import { SOURCE_LABEL, SleepLog, fmtDay, fmtDur, fmtTime, pad, score, timeAgo, today, ymd } from '../core/util';

const R = 120;
const LEN = Math.PI * R;

@Component({
  selector: 'app-resumen',
  imports: [RouterLink],
  template: `
  <div class="view">
    <div class="grid-hero">
      <div class="panel hero">
        @if (last(); as l) {
          <div class="hero-label">{{ heroLabel() }}</div>
          <div class="arc-wrap">
            <svg viewBox="0 0 300 175" class="arc" role="img" [attr.aria-label]="'Avance de tu meta de sueño: ' + pctText() + '%'">
              <defs><linearGradient id="arcg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a99bff"/><stop offset="1" stop-color="#ffb48a"/></linearGradient></defs>
              <path d="M30 150 A120 120 0 0 1 270 150" class="arc-track"/>
              @if (pct() > 0) {
                <path d="M30 150 A120 120 0 0 1 270 150" class="arc-fill" [style.--fill]="fill()" [style.--len]="len"/>
                <circle [attr.cx]="dot().x" [attr.cy]="dot().y" r="9" class="arc-dot"/>
              }
              <text x="30" y="173" text-anchor="middle">0 h</text>
              <text x="270" y="173" text-anchor="middle">{{ goalLabel() }} h</text>
            </svg>
            <div class="arc-center">
              <div class="arc-big">{{ dur(l.duration_minutes) }}</div>
              <div class="arc-sub">{{ pct() >= 1 ? 'Meta cumplida' : 'Faltaron ' + dur(data.goalMin() - l.duration_minutes) }}</div>
            </div>
          </div>
          <div class="hero-meta">
            <span>Dormiste <strong>{{ time(l.bedtime) }}</strong></span>
            <span>Despertaste <strong>{{ time(l.wake_time) }}</strong></span>
            <span>Puntaje <strong>{{ score(l) }}</strong>/100</span>
          </div>
          <div class="hero-sync">Registro desde {{ sourceLabel(l.source) }}, {{ ago(l.updated_at || l.created_at) }}</div>
        } @else {
          <div class="empty">
            <h3>{{ data.loaded() ? 'Aún no hay noches registradas' : 'Cargando tus datos…' }}</h3>
            @if (data.loaded()) {
              <p>Registra la de anoche o abre la app para sincronizar tus datos.</p>
              <a class="btn primary" routerLink="/registrar">Registrar mi primera noche</a>
            }
          </div>
        }
      </div>

      <div class="panel week">
        <h3>Meta de la semana</h3>
        <div class="week-count">{{ week().met }} <small>de 7 noches con tu meta</small></div>
        <div class="dots">
          @for (d of week().dots; track $index) {
            <div class="dot" [class.met]="d.state === 'met'" [class.miss]="d.state === 'miss'">
              <i [title]="d.title"></i>{{ d.label }}
            </div>
          }
        </div>
        <p class="muted">Cuenta como cumplida una noche de {{ goalLabel() }} h o más.</p>
      </div>
    </div>

    <div class="panel stats">
      <div class="stat"><b>{{ stats().avg }}</b><span>Promedio de 7 días</span></div>
      <div class="stat"><b>{{ stats().score }}</b><span>Puntaje promedio</span></div>
      <div class="stat"><b>{{ stats().streak }}</b><span>Noches seguidas con meta</span></div>
      <div class="stat"><b>{{ stats().bedtime }}</b><span>Hora típica de dormir</span></div>
    </div>

    <div class="grid-two">
      <div class="panel">
        <h3>Últimos 14 días</h3>
        <div class="chart-box"><canvas #cv aria-label="Horas dormidas por día"></canvas></div>
      </div>
      <div class="panel">
        <h3>Calidad de tus noches</h3>
        @if (quality().total) {
          @for (q of quality().rows; track q.n) {
            <div class="qrow"><span>{{ q.n }}</span><div class="qbar"><i [style.width.%]="q.pct"></i></div><span>{{ q.count }}</span></div>
          }
        } @else {
          <p class="muted">Cuando registres noches verás aquí cómo dormiste.</p>
        }
      </div>
    </div>
  </div>`,
})
export class ResumenComponent {
  data = inject(DataService);
  len = LEN.toFixed(1);
  private cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private chart?: Chart;

  last = computed(() => this.data.logs()[0] ?? null);
  pct = computed(() => { const l = this.last(); return l ? Math.max(0, Math.min(1, l.duration_minutes / this.data.goalMin())) : 0; });
  pctText = computed(() => Math.round(this.pct() * 100));
  fill = computed(() => (LEN * this.pct()).toFixed(1));
  dot = computed(() => {
    const a = Math.PI * this.pct();
    return { x: (150 - R * Math.cos(a)).toFixed(1), y: (150 - R * Math.sin(a)).toFixed(1) };
  });
  goalLabel = computed(() => (this.data.goalMin() / 60).toString().replace('.', ','));
  heroLabel = computed(() => {
    const l = this.last();
    return !l ? '' : l.sleep_date === ymd(today()) ? 'Anoche' : fmtDay(l.sleep_date);
  });

  private byDate = computed(() => Object.fromEntries(this.data.logs().map(l => [l.sleep_date, l])) as Record<string, SleepLog>);

  week = computed(() => {
    const g = this.data.goalMin(), by = this.byDate();
    const dots: { state: '' | 'met' | 'miss'; label: string; title: string }[] = [];
    let met = 0;
    for (let i = 6; i >= 0; i--) {
      const d = today(); d.setDate(d.getDate() - i);
      const l = by[ymd(d)];
      const ok = !!l && l.duration_minutes >= g;
      if (ok) met++;
      dots.push({
        state: ok ? 'met' : l ? 'miss' : '',
        label: d.toLocaleDateString('es-MX', { weekday: 'narrow' }),
        title: l ? fmtDur(l.duration_minutes) : 'Sin registro',
      });
    }
    return { met, dots };
  });

  stats = computed(() => {
    const logs = this.data.logs(), g = this.data.goalMin(), by = this.byDate();
    const from7 = ymd(new Date(today().getTime() - 6 * 864e5));
    const l7 = logs.filter(l => l.sleep_date >= from7);
    const avg = l7.length ? fmtDur(l7.reduce((a, l) => a + l.duration_minutes, 0) / l7.length) : '—';
    const sc = l7.length ? String(Math.round(l7.reduce((a, l) => a + score(l, g), 0) / l7.length)) : '—';

    let streak = 0;
    const d = today();
    if (!by[ymd(d)]) d.setDate(d.getDate() - 1);
    while (by[ymd(d)] && by[ymd(d)].duration_minutes >= g) { streak++; d.setDate(d.getDate() - 1); }

    const recent = logs.slice(0, 14);
    let bedtime = '—';
    if (recent.length) {
      const mins = recent.map(l => { const t = new Date(l.bedtime); return (t.getHours() * 60 + t.getMinutes() - 720 + 1440) % 1440; });
      const avgM = Math.round(mins.reduce((a, b) => a + b, 0) / mins.length);
      const t = (avgM + 720) % 1440;
      bedtime = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
    }
    return { avg, score: sc, streak, bedtime };
  });

  quality = computed(() => {
    const recent = this.data.logs().slice(0, 30), counts = [0, 0, 0, 0, 0];
    recent.forEach(l => { if (l.quality) counts[l.quality - 1]++; });
    const max = Math.max(1, ...counts);
    return {
      total: recent.length,
      rows: [5, 4, 3, 2, 1].map(n => ({ n, count: counts[n - 1], pct: (counts[n - 1] / max) * 100 })),
    };
  });

  dur = fmtDur;
  time = fmtTime;
  ago = timeAgo;
  score = (l: SleepLog) => score(l, this.data.goalMin());
  sourceLabel = (s: string) => SOURCE_LABEL[s] ?? s;

  constructor() {
    effect(() => {
      const c = this.cv(), by = this.byDate(), g = this.data.goalMin();
      if (!c) return;
      const labels: string[] = [], vals: (number | null)[] = [], colors: string[] = [];
      for (let i = 13; i >= 0; i--) {
        const d = today(); d.setDate(d.getDate() - i);
        const l = by[ymd(d)];
        labels.push(d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }));
        vals.push(l ? +(l.duration_minutes / 60).toFixed(2) : null);
        colors.push(l && l.duration_minutes >= g ? '#ffb48a' : '#a99bff');
      }
      this.chart?.destroy();
      this.chart = new Chart(c.nativeElement, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            { label: 'Horas dormidas', data: vals, backgroundColor: colors, borderRadius: 6, maxBarThickness: 26 },
            { type: 'line', label: 'Meta', data: labels.map(() => g / 60), borderColor: '#7fe0c8', borderDash: [6, 6], pointRadius: 0, borderWidth: 1.5 },
          ],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: { beginAtZero: true, suggestedMax: 10, grid: { color: 'rgba(190,200,255,.08)' }, ticks: { callback: v => v + ' h' } },
            x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 7 } },
          },
        },
      });
    });
    inject(DestroyRef).onDestroy(() => this.chart?.destroy());
  }
}
