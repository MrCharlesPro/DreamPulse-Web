import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastService } from './core/toast.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <router-outlet />
    @if (toast.msg(); as t) {
      <div class="toast show" role="status" aria-live="polite" [attr.data-kind]="t.kind">{{ t.text }}</div>
    }
  `,
})
export class AppComponent {
  toast = inject(ToastService);
}
