import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private router = inject(Router);

  readonly client: SupabaseClient = createClient(environment.supabaseUrl, environment.supabaseKey);
  readonly user = signal<User | null>(null);
  /** Se resuelve cuando ya se leyó la sesión guardada (para los guards). */
  readonly ready: Promise<void>;

  constructor() {
    this.ready = this.client.auth.getSession().then(({ data }) => {
      this.user.set(data.session?.user ?? null);
    });
    this.client.auth.onAuthStateChange((_event, session) => {
      const hadUser = !!this.user();
      this.user.set(session?.user ?? null);
      if (!session && hadUser) this.router.navigateByUrl('/login');
    });
  }

  signIn(email: string, password: string) {
    return this.client.auth.signInWithPassword({ email, password });
  }
  signUp(email: string, password: string, displayName: string) {
    return this.client.auth.signUp({ email, password, options: { data: { display_name: displayName } } });
  }
  signOut() {
    return this.client.auth.signOut();
  }
}
