import { Injectable, computed, inject, signal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { ToastService } from './toast.service';
import { Profile, Reading, SleepLog, friendlyError } from './util';

const QUERY_TIMEOUT_MS = 10_000;
const CACHE_PREFIX = 'dreampulse:offline:v1';
type CacheTable = 'profiles' | 'sleep_logs' | 'wearable_readings';

interface CachedResult<T> {
  data: T;
  fetchedAt: string;
}

interface CachedTables {
  profiles: CachedResult<Profile | null> | null;
  sleep_logs: CachedResult<SleepLog[]> | null;
  wearable_readings: CachedResult<Reading[]> | null;
}

@Injectable({ providedIn: 'root' })
export class DataService {
  private sb = inject(SupabaseService);
  private toast = inject(ToastService);

  readonly profile = signal<Profile | null>(null);
  readonly logs = signal<SleepLog[]>([]);
  readonly readings = signal<Reading[]>([]);
  readonly loaded = signal(false);
  readonly offline = signal(false);
  private readonly cacheDate = signal<string | null>(null);
  readonly offlineNotice = computed(() => {
    if (!this.offline()) return null;
    const date = this.cacheDate();
    return date
      ? `Sin conexión: mostrando datos guardados el ${new Date(date).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}`
      : 'Sin conexión y aún no hay datos guardados';
  });
  /** Registro que se está editando en la pantalla "Registrar". */
  readonly editing = signal<SleepLog | null>(null);

  readonly goalMin = computed(() => Math.round((this.profile()?.goal_hours ?? 8) * 60));

  private channel?: RealtimeChannel;
  private refreshT?: ReturnType<typeof setTimeout>;
  private listeningForConnectivity = false;
  private loadSequence = 0;
  private cacheWarningShown = false;

  private readonly onOffline = () => {
    this.loadSequence++;
    this.offline.set(true);
    const uid = this.sb.user()?.id;
    if (!uid) return;
    this.showCachedData(this.readCaches(uid));
    this.loaded.set(true);
  };

  private readonly onOnline = () => {
    this.offline.set(false);
    void this.loadAll().then(() => this.subscribe());
  };

  private get db() { return this.sb.client; }
  private get uid() { return this.sb.user()!.id; }

  async start() {
    this.watchConnectivity();
    try {
      await this.loadAll();
      this.subscribe();
    } catch (e) {
      this.toast.show(friendlyError(e), 'err');
      const uid = this.sb.user()?.id;
      if (uid) this.showCachedData(this.readCaches(uid));
      this.offline.set(true);
      this.loaded.set(true);
    }
  }

  stop() {
    this.loadSequence++;
    if (this.channel) { this.db.removeChannel(this.channel); this.channel = undefined; }
    clearTimeout(this.refreshT);
    if (this.listeningForConnectivity && typeof window !== 'undefined') {
      window.removeEventListener('offline', this.onOffline);
      window.removeEventListener('online', this.onOnline);
      this.listeningForConnectivity = false;
    }
    this.profile.set(null); this.logs.set([]); this.readings.set([]);
    this.editing.set(null); this.loaded.set(false); this.offline.set(false);
    this.cacheDate.set(null);
  }

  async loadAll() {
    const uid = this.sb.user()?.id;
    if (!uid) {
      this.loaded.set(true);
      return;
    }
    const requestId = ++this.loadSequence;
    const cached = this.readCaches(uid);
    if (!this.isOnline) {
      this.offline.set(true);
      this.showCachedData(cached);
      this.loaded.set(true);
      return;
    }

    this.offline.set(false);
    let updatedCache = cached;
    try {
      const [profileResult, logsResult, readingsResult] = await Promise.allSettled([
        this.withTimeout(
          this.db.from('profiles').select('*').eq('id', uid).maybeSingle(),
          'profiles',
        ),
        this.withTimeout(
          this.db.from('sleep_logs').select('*')
            .order('sleep_date', { ascending: false }).limit(500),
          'sleep_logs',
        ),
        this.withTimeout(
          this.db.from('wearable_readings').select('*')
            .order('recorded_at', { ascending: false }).limit(300),
          'wearable_readings',
        ),
      ]);
      if (requestId !== this.loadSequence) return;

      let failed = false;
      let profile: Profile | null;
      let logs: SleepLog[];
      let readings: Reading[];

      if (profileResult.status === 'fulfilled' && !profileResult.value.error) {
        profile = profileResult.value.data as Profile | null;
        if (profile) {
          updatedCache.profiles =
            this.writeCache(uid, 'profiles', profile) ?? cached.profiles;
        }
        if (!profile) {
          const created = await Promise.allSettled([
            this.withTimeout(
              this.db.from('profiles')
                .upsert({
                  id: uid,
                  display_name: (this.sb.user()?.email ?? '').split('@')[0],
                })
                .select().single(),
              'profiles',
            ),
          ]);
          if (requestId !== this.loadSequence) return;
          const createResult = created[0];
          if (createResult.status === 'fulfilled' && !createResult.value.error) {
            profile = createResult.value.data as Profile;
            updatedCache.profiles =
              this.writeCache(uid, 'profiles', profile) ?? cached.profiles;
          } else {
            failed = true;
            profile = cached.profiles?.data ?? null;
          }
        }
      } else {
        failed = true;
        profile = cached.profiles?.data ?? null;
      }

      if (logsResult.status === 'fulfilled' && !logsResult.value.error) {
        logs = (logsResult.value.data ?? []) as SleepLog[];
        updatedCache.sleep_logs =
          this.writeCache(uid, 'sleep_logs', logs) ?? cached.sleep_logs;
      } else {
        failed = true;
        logs = cached.sleep_logs?.data ?? [];
      }

      if (readingsResult.status === 'fulfilled' && !readingsResult.value.error) {
        readings = (readingsResult.value.data ?? []) as Reading[];
        updatedCache.wearable_readings =
          this.writeCache(uid, 'wearable_readings', readings) ??
          cached.wearable_readings;
      } else {
        failed = true;
        readings = cached.wearable_readings?.data ?? [];
      }

      if (requestId !== this.loadSequence) return;
      this.profile.set(profile);
      this.logs.set(logs);
      this.readings.set(readings);
      this.cacheDate.set(this.latestCacheDate(updatedCache));
      this.offline.set(failed || !this.isOnline);
    } catch (error) {
      if (requestId !== this.loadSequence) return;
      this.toast.show(friendlyError(error), 'err');
      this.showCachedData(cached);
      this.offline.set(true);
    } finally {
      if (requestId === this.loadSequence) this.loaded.set(true);
    }
  }

  private subscribe() {
    if (this.channel || this.offline()) return;
    const uid = this.uid;
    const onChange = (payload: { new?: { source?: string } }) => {
      const from = payload.new?.source;
      clearTimeout(this.refreshT);
      this.refreshT = setTimeout(async () => {
        await this.loadAll();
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
    const { error } = await this.withTimeout(
      this.db.from('sleep_logs')
        .upsert({ ...row, user_id: this.uid, source: 'web' }, { onConflict: 'user_id,sleep_date' }),
      'sleep_logs',
    );
    if (error) throw error;
    await this.loadAll();
  }

  async deleteLog(id: string) {
    const { error } = await this.withTimeout(
      this.db.from('sleep_logs').delete().eq('id', id),
      'sleep_logs',
    );
    if (error) throw error;
    await this.loadAll();
  }

  /* ---- reloj ---- */
  async addTestReading() {
    const { error } = await this.withTimeout(
      this.db.from('wearable_readings').insert({
        user_id: this.uid,
        heart_rate: 52 + Math.floor(Math.random() * 28),
        movement: +Math.random().toFixed(2),
        spo2: 95 + Math.floor(Math.random() * 5),
        device_name: 'Lectura de prueba (web)',
        source: 'web',
      }),
      'wearable_readings',
    );
    if (error) throw error;
    await this.loadAll();
  }

  /* ---- perfil ---- */
  async saveProfile(p: Pick<Profile, 'display_name' | 'goal_hours' | 'target_bedtime' | 'target_wake'>) {
    const { data, error } = await this.withTimeout(
      this.db.from('profiles').update(p).eq('id', this.uid).select().single(),
      'profiles',
    );
    if (error) throw error;
    const profile = data as Profile;
    this.profile.set(profile);
    const cached = this.readCaches(this.uid);
    this.cacheDate.set(
      this.latestCacheDate({
        ...cached,
        profiles: this.writeCache(this.uid, 'profiles', profile) ?? cached.profiles,
      }),
    );
  }

  private watchConnectivity() {
    if (this.listeningForConnectivity || typeof window === 'undefined') return;
    window.addEventListener('offline', this.onOffline);
    window.addEventListener('online', this.onOnline);
    this.listeningForConnectivity = true;
    if (!this.isOnline) this.onOffline();
  }

  private get isOnline() {
    return typeof navigator === 'undefined' || navigator.onLine;
  }

  private async withTimeout<T>(request: PromiseLike<T>, table: CacheTable): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        Promise.resolve(request),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`La consulta a ${table} excedió el tiempo límite.`)),
            QUERY_TIMEOUT_MS,
          );
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private cacheKey(uid: string, table: CacheTable) {
    return `${CACHE_PREFIX}:${uid}:${table}`;
  }

  private readCache<T>(uid: string, table: CacheTable): CachedResult<T> | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const serialized = localStorage.getItem(this.cacheKey(uid, table));
      if (!serialized) return null;
      const parsed: unknown = JSON.parse(serialized);
      if (!parsed || typeof parsed !== 'object') return null;
      const entry = parsed as Record<string, unknown>;
      if (
        !Object.prototype.hasOwnProperty.call(entry, 'data') ||
        typeof entry['fetchedAt'] !== 'string' ||
        Number.isNaN(Date.parse(entry['fetchedAt']))
      ) return null;
      return { data: entry['data'] as T, fetchedAt: entry['fetchedAt'] };
    } catch {
      this.reportCacheFailure();
      return null;
    }
  }

  private writeCache<T>(
    uid: string,
    table: CacheTable,
    data: T,
  ): CachedResult<T> | null {
    const result = { data, fetchedAt: new Date().toISOString() };
    if (typeof localStorage === 'undefined') return null;
    try {
      localStorage.setItem(this.cacheKey(uid, table), JSON.stringify(result));
      return result;
    } catch {
      this.reportCacheFailure();
      return null;
    }
  }

  private readCaches(uid: string): CachedTables {
    return {
      profiles: this.readCache<Profile | null>(uid, 'profiles'),
      sleep_logs: this.readCache<SleepLog[]>(uid, 'sleep_logs'),
      wearable_readings: this.readCache<Reading[]>(uid, 'wearable_readings'),
    };
  }

  private showCachedData(cached: CachedTables) {
    this.profile.set(cached.profiles?.data ?? null);
    this.logs.set(cached.sleep_logs?.data ?? []);
    this.readings.set(cached.wearable_readings?.data ?? []);
    this.cacheDate.set(this.latestCacheDate(cached));
  }

  private latestCacheDate(cached: CachedTables) {
    return [
      cached.profiles?.fetchedAt,
      cached.sleep_logs?.fetchedAt,
      cached.wearable_readings?.fetchedAt,
    ]
      .filter((date): date is string => !!date)
      .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
  }

  private reportCacheFailure() {
    if (this.cacheWarningShown) return;
    this.cacheWarningShown = true;
    this.toast.show('No se pudieron leer o guardar datos sin conexión en este navegador.', 'err');
  }
}
