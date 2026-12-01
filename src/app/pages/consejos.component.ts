import { Component, computed, inject } from '@angular/core';
import { DataService } from '../core/data.service';
import { hhmm, pad } from '../core/util';

@Component({
  selector: 'app-consejos',
  template: `
  <div class="view">
    <div class="panel bedtime">
      <div>
        <h3 style="margin-bottom:4px">Tu hora ideal para acostarte</h3>
        <p class="muted">Para despertar a las {{ wake() }} y dormir {{ hours() }} h.</p>
      </div>
      <b>{{ ideal() }}</b>
    </div>
    <div class="tips">
      <article><h4>Horario constante</h4><p>Dormir y despertar a la misma hora, incluso en fin de semana, estabiliza tu reloj interno.</p></article>
      <article><h4>Pantallas fuera</h4><p>Deja el celular una hora antes de dormir. La luz azul retrasa la melatonina.</p></article>
      <article><h4>Cafeína temprano</h4><p>Evita café y bebidas energéticas después de media tarde.</p></article>
      <article><h4>Cuarto fresco y oscuro</h4><p>Entre 18 y 20 °C, con cortinas cerradas y sin luces de standby.</p></article>
      <article><h4>Luz en la mañana</h4><p>Salir diez minutos al sol al despertar ayuda a dormirte más fácil esa noche.</p></article>
      <article><h4>Cena ligera</h4><p>Cenar pesado justo antes de acostarte fragmenta el sueño.</p></article>
    </div>
  </div>`,
})
export class ConsejosComponent {
  private data = inject(DataService);
  wake = computed(() => hhmm(this.data.profile()?.target_wake) || '06:30');
  hours = computed(() => String(this.data.profile()?.goal_hours ?? 8).replace('.', ','));
  ideal = computed(() => {
    const [h, m] = this.wake().split(':').map(Number);
    const t = ((h * 60 + m) - this.data.goalMin() + 1440) % 1440;
    return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
  });
}
