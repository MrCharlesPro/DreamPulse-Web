import { signal } from '@angular/core';
import { fakeAsync, flushMicrotasks, TestBed, tick } from '@angular/core/testing';
import { User } from '@supabase/supabase-js';
import { DataService } from './data.service';
import { SupabaseService } from './supabase.service';
import { ToastService } from './toast.service';
import { SleepLog } from './util';

interface QueryResponse {
  data: unknown;
  error: unknown | null;
}

describe('DataService offline fallback', () => {
  const uid = 'offline-test-user';
  const cachePrefix = `dreampulse:offline:v1:${uid}:`;
  let service: DataService;
  let responses: Record<string, QueryResponse | Promise<QueryResponse>>;
  let hangSleepLogs: boolean;
  let online: jasmine.Spy;

  const makeSleepLog = (id: string, sleepDate: string): SleepLog => ({
    id,
    user_id: uid,
    sleep_date: sleepDate,
    bedtime: '2026-11-28T22:00:00.000Z',
    wake_time: '2026-11-29T06:00:00.000Z',
    duration_minutes: 480,
    quality: 4,
    mood: null,
    notes: null,
    source: 'web',
    avg_heart_rate: null,
    created_at: '2026-11-29T06:00:00.000Z',
    updated_at: '2026-11-29T06:00:00.000Z',
  });

  beforeEach(() => {
    localStorage.clear();
    responses = {
      profiles: {
        data: {
          id: uid,
          display_name: 'Dreamer',
          goal_hours: 8,
          target_bedtime: '22:30',
          target_wake: '06:30',
        },
        error: null,
      },
      sleep_logs: { data: [], error: null },
      wearable_readings: { data: [], error: null },
    };
    hangSleepLogs = false;
    online = spyOnProperty(navigator, 'onLine', 'get').and.returnValue(true);

    const user = signal<User | null>({ id: uid, email: 'dreamer@example.com' } as User);
    const channel = {
      on: () => channel,
      subscribe: () => channel,
    };
    const client = {
      from: (table: string) => {
        const response = hangSleepLogs && table === 'sleep_logs'
          ? new Promise<QueryResponse>(() => {})
          : Promise.resolve(responses[table] ?? { data: null, error: null });
        const query: Record<string, unknown> = {};
        for (const method of ['select', 'eq', 'order', 'upsert', 'update', 'delete']) {
          query[method] = () => query;
        }
        query['maybeSingle'] = () => response;
        query['limit'] = () => response;
        query['single'] = () => response;
        query['insert'] = () => response;
        query['then'] = response.then.bind(response);
        return query;
      },
      channel: () => channel,
      removeChannel: () => Promise.resolve('ok'),
    } as unknown as SupabaseService['client'];

    TestBed.configureTestingModule({
      providers: [
        DataService,
        { provide: SupabaseService, useValue: { client, user } },
        { provide: ToastService, useValue: { show: jasmine.createSpy('show') } },
      ],
    });
    service = TestBed.inject(DataService);
  });

  afterEach(() => {
    service.stop();
    localStorage.clear();
  });

  it('uses cached table data and its saved date when offline', async () => {
    const fetchedAt = '2026-11-29T18:30:00.000Z';
    const cachedLogs = [makeSleepLog('sleep-1', '2026-11-28')];
    localStorage.setItem(
      `${cachePrefix}sleep_logs`,
      JSON.stringify({ data: cachedLogs, fetchedAt }),
    );
    online.and.returnValue(false);

    await service.loadAll();

    expect(service.logs()).toEqual(cachedLogs);
    expect(service.loaded()).toBeTrue();
    expect(service.offlineNotice()).toContain('Sin conexión: mostrando datos guardados el ');
  });

  it('shows the no-cache message and completes loading while offline', async () => {
    online.and.returnValue(false);

    await service.loadAll();

    expect(service.loaded()).toBeTrue();
    expect(service.offlineNotice()).toBe('Sin conexión y aún no hay datos guardados');
  });

  it('reloads from Supabase and hides the notice when connectivity returns', async () => {
    const stale = [makeSleepLog('sleep-old', '2026-11-27')];
    localStorage.setItem(
      `${cachePrefix}sleep_logs`,
      JSON.stringify({ data: stale, fetchedAt: '2026-11-28T12:00:00.000Z' }),
    );
    online.and.returnValue(false);
    await service.start();
    expect(service.logs()).toEqual(stale);
    expect(service.offline()).toBeTrue();

    const fresh = [makeSleepLog('sleep-new', '2026-11-29')];
    responses['sleep_logs'] = { data: fresh, error: null };
    online.and.returnValue(true);
    window.dispatchEvent(new Event('online'));
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(service.logs()).toEqual(fresh);
    expect(service.offline()).toBeFalse();
    expect(service.offlineNotice()).toBeNull();
  });

  it('caches successful results from all three tables with query timestamps', async () => {
    await service.loadAll();

    for (const table of ['profiles', 'sleep_logs', 'wearable_readings']) {
      const cached = JSON.parse(localStorage.getItem(`${cachePrefix}${table}`) ?? 'null') as {
        data: unknown;
        fetchedAt: string;
      } | null;
      expect(cached).not.toBeNull();
      expect(cached?.fetchedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    }
    expect(service.offline()).toBeFalse();
  });

  it('falls back after a query timeout instead of staying in loading state', fakeAsync(() => {
    const cachedLogs = [makeSleepLog('sleep-2', '2026-11-27')];
    localStorage.setItem(
      `${cachePrefix}sleep_logs`,
      JSON.stringify({ data: cachedLogs, fetchedAt: '2026-11-28T12:00:00.000Z' }),
    );
    hangSleepLogs = true;
    let completed = false;

    void service.loadAll().then(() => { completed = true; });
    tick(10_001);
    flushMicrotasks();

    expect(completed).toBeTrue();
    expect(service.loaded()).toBeTrue();
    expect(service.logs()).toEqual(cachedLogs);
    expect(service.offline()).toBeTrue();
  }));
});
