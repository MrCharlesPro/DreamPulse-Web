import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SupabaseService } from './supabase.service';

export const authGuard: CanActivateFn = async () => {
  const sb = inject(SupabaseService);
  const router = inject(Router);
  await sb.ready;
  return sb.user() ? true : router.createUrlTree(['/login']);
};

export const loginGuard: CanActivateFn = async () => {
  const sb = inject(SupabaseService);
  const router = inject(Router);
  await sb.ready;
  return sb.user() ? router.createUrlTree(['/resumen']) : true;
};
