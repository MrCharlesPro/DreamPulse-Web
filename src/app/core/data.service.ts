import { Injectable, computed, inject, signal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { ToastService } from './toast.service';
import { Profile, Reading, SleepLog, friendlyError } from './util';

@Injectable({ providedIn: 'root' })
export class DataService {
  private sb = inject(SupabaseService);
  private toast = inject(ToastService);

  readonly profile = signal<Profile | null>(null);
  readonly logs = signal<SleepLog[]>([]);
  readonly readings = signal<Reading[]>([]);
  readonly loaded = signal(false);
  /** Registro que se está editando en la pantalla "Registrar". */
  readonly editing = signal<SleepLog | null>(null);

  readonly goalMin = computed(() => Math.round((this.profile()?.goal_hours ?? 8) * 60));

  private channel?: RealtimeChannel;
  private refreshT?: ReturnType<typeof setTimeout>;

  private get db() { return this.sb.client; }
  private get uid() { return this.sb.user()!.id; }

  async start() {
    try {
      await this.loadAll();
      this.subscribe();
    } catch (e) {
      this.toast.show(friendlyError(e), 'err');
    }
  }

  stop() {
    if (this.channel) { this.db.removeChannel(this.channel); this.channel = undefined; }
    this.profile.set(null); this.logs.set([]); this.readings.set([]);
    this.editing.set(null); this.loaded.set(false);
  }

  async loadAll() {
    const uid = this.uid;
    const [p, l, r] = await Promise.all([
      this.db.from('profiles').select('*').eq('id', uid).maybeSingle(),
      this.db.from('sleep_logs').select('*').order('sleep_date', { ascending: false }).limit(500),
      this.db.from('wearable_readings').select('*').order('recorded_at', { ascending: false }).limit(300),
    ]);
    if (l.error) throw l.error;
    if (r.error) throw r.error;
    let profile = p.data as Profile | null;
    if (!profile) {
      const ins = await this.db.from('profiles')
        .upsert({ id: uid, display_name: (this.sb.user()!.email ?? '').split('@')[0] })
        .select().single();
      if (ins.error) throw ins.error;
      profile = ins.data as Profile;
    }
    this.profile.set(profile);
    this.logs.set((l.data ?? []) as SleepLog[]);
    this.readings.set((r.data ?? []) as Reading[]);
    this.loaded.set(true);
  }

  private subscribe() {
    const uid = this.uid;
    const onChange = (payload: { new?: { source?: string } }) => {
      const from = payload.new?.source;
      clearTimeout(this.refreshT);
      this.refreshT = setTimeout(async () => {
        try { await this.loadAll(); } catch { /* silencioso */ }
        if (from && from !== 'web') this.toast.show('Datos nuevos desde tu app');
      }, 350);
    };
    this.channel = this.db.channel('dp-' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sleep_logs', filter: `user_id=eq.${uid}` }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wearable_readings', filter: `user_id=eq.${uid}` }, onChange)
      .subscribe();
  }

  /* ---- sueño ---- */
  async saveLog(row: Partial<SleepLog>) {
    const { error } = await this.db.from('sleep_logs')
      .upsert({ ...row, user_id: this.uid, source: 'web' }, { onConflict: 'user_id,sleep_date' });
    if (error) throw error;
    await this.loadAll();
  }

  async deleteLog(id: string) {
    const { error } = await this.db.from('sleep_logs').delete().eq('id', id);
    if (error) throw error;
    await this.loadAll();
  }

  /* ---- reloj ---- */
  async addTestReading() {
    const { error } = await this.db.from('wearable_readings').insert({
      user_id: this.uid,
      heart_rate: 52 + Math.floor(Math.random() * 28),
      movement: +Math.random().toFixed(2),
      spo2: 95 + Math.floor(Math.random() * 5),
      device_name: 'Lectura de prueba (web)',
      source: 'web',
    });
    if (error) throw error;
    await this.loadAll();
  }

  /* ---- perfil ---- */
  async saveProfile(p: Pick<Profile, 'display_name' | 'goal_hours' | 'target_bedtime' | 'target_wake'>) {
    const { data, error } = await this.db.from('profiles').update(p).eq('id', this.uid).select().single();
    if (error) throw error;
    this.profile.set(data as Profile);
  }
}
