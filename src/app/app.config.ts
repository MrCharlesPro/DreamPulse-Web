import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withHashLocation } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    // Rutas con # (/#/resumen): funcionan en cualquier hosting sin configuración extra.
    provideRouter(routes, withHashLocation()),
  ],
};
