export type Source = 'web' | 'app' | 'wearable';

export interface Profile {
  id: string;
  display_name: string | null;
  goal_hours: number;
  target_bedtime: string;
  target_wake: string;
}
export interface SleepLog {
  id: string;
  user_id: string;
  sleep_date: string;
  bedtime: string;
  wake_time: string;
  duration_minutes: number;
  quality: number | null;
  mood: string | null;
  notes: string | null;
  source: Source;
  avg_heart_rate: number | null;
  created_at: string;
  updated_at: string;
}
export interface Reading {
  id: string;
  user_id: string;
  recorded_at: string;
  heart_rate: number | null;
  movement: number | null;
  spo2: number | null;
  device_name: string | null;
  source: Source;
}

export const SOURCE_LABEL: Record<string, string> = { web: 'Web', app: 'App', wearable: 'Reloj' };
export const MOOD_LABEL: Record<string, string> = {
  descansado: 'Descansado', normal: 'Normal', cansado: 'Cansado', irritable: 'Irritable',
};

export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const hhmm = (s?: string | null) => String(s ?? '').slice(0, 5);

export function fmtDur(min: number | null | undefined): string {
  if (min == null) return '—';
  const t = Math.round(min);
  return `${Math.floor(t / 60)} h ${pad(t % 60)} min`;
}
export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
export const fmtDay = (s: string) =>
  parseYmd(s).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' });

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'hace unos segundos';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
}

/** Puntaje 0-100: 60% duración vs meta + 40% calidad (misma fórmula que la app). */
export function score(l: SleepLog, goalMin: number): number {
  return Math.round(Math.min(l.duration_minutes / goalMin, 1) * 60 + ((l.quality || 3) / 5) * 40);
}

/** Convierte día + horas locales a timestamps UTC. Si dormir >= despertar, dormir fue el día anterior. */
export function buildTimestamps(dateStr: string, bedStr: string, wakeStr: string) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [bh, bm] = bedStr.split(':').map(Number);
  const [wh, wm] = wakeStr.split(':').map(Number);
  const wake = new Date(y, m - 1, d, wh, wm);
  let bed = new Date(y, m - 1, d, bh, bm);
  if (bed >= wake) bed = new Date(y, m - 1, d - 1, bh, bm);
  return { bed, wake, bedtime: bed.toISOString(), wake_time: wake.toISOString() };
}

export function friendlyError(err: unknown): string {
  const m = (err as { message?: string })?.message ?? String(err);
  if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
  if (/already registered/i.test(m)) return 'Ese correo ya tiene cuenta. Usa “Entrar”.';
  if (/at least 6/i.test(m)) return 'La contraseña debe tener al menos 6 caracteres.';
  if (/Email not confirmed/i.test(m)) return 'Confirma tu correo primero (revisa tu bandeja).';
  if (/valid email|invalid format/i.test(m)) return 'Escribe un correo válido.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sin conexión con Supabase. Revisa tu internet.';
  return m;
}
