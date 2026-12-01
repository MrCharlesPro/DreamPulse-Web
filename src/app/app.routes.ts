import { Routes } from '@angular/router';
import { authGuard, loginGuard } from './core/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [loginGuard],
    loadComponent: () => import('./pages/login.component').then(m => m.LoginComponent),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/shell.component').then(m => m.ShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'resumen' },
      { path: 'resumen', loadComponent: () => import('./pages/resumen.component').then(m => m.ResumenComponent) },
      { path: 'registrar', loadComponent: () => import('./pages/registrar.component').then(m => m.RegistrarComponent) },
      { path: 'historial', loadComponent: () => import('./pages/historial.component').then(m => m.HistorialComponent) },
      { path: 'reloj', loadComponent: () => import('./pages/reloj.component').then(m => m.RelojComponent) },
      { path: 'metas', loadComponent: () => import('./pages/metas.component').then(m => m.MetasComponent) },
      { path: 'consejos', loadComponent: () => import('./pages/consejos.component').then(m => m.ConsejosComponent) },
    ],
  },
  { path: '**', redirectTo: '' },
];
