# DreamPulse Web (Angular 19 + Supabase)

Misma cuenta y mismas tablas que la app Flutter → los datos se comparten en tiempo real.

```
App Flutter ──┐
              ├──> Supabase (Auth + Postgres + Realtime)
Web Angular ──┘
```

## 1. Crear las tablas en Supabase (una sola vez)

| # | Acción |
|---|--------|
| 1 | https://supabase.com/dashboard → tu proyecto → **SQL Editor → New query** |
| 2 | Abre `supabase/schema.sql`, copia **todo**, pégalo y **Run** |
| 3 | Debe decir *Success*. Revisa **Table Editor**: `profiles`, `sleep_logs`, `wearable_readings` |
| 4 | **Authentication → Sign In / Providers → Email** → desactiva **Confirm email** (solo para pruebas) |

## 2. Ejecutar la web (Git Bash)

Requisito: Node 20 o 22 (`node -v`).

```bash
cd dreampulse-angular
npm install
npm start
```

Abre http://localhost:4200

> Las llaves ya están en `src/environments/environment.ts`.

## 3. Probar

| Prueba | Resultado esperado |
|--------|--------------------|
| Crear cuenta | Entra al Resumen |
| Registrar una noche (23:00 → 06:30) | Aparece en Resumen e Historial |
| Historial → Editar / Borrar / CSV | Funciona y cambia en `sleep_logs` |
| Reloj → *Enviar lectura de prueba* | Se dibuja el ritmo cardiaco |
| Metas → cambiar horas | El arco usa la nueva meta |

## 4. Desplegar

```bash
npm run build
```

La carpeta final es `dist/dreampulse-angular/browser`.

| Opción | Pasos |
|--------|-------|
| **Netlify (rápida)** | https://app.netlify.com/drop → arrastra la carpeta `browser` |
| **Vercel** | Sube el proyecto a GitHub → Import → Build: `npm run build` → Output: `dist/dreampulse-angular/browser` |
| **GitHub Pages** | Sube el contenido de `browser` a la rama `gh-pages` |

Usa rutas con `#` (`/#/resumen`), así no necesita configuración extra en ningún hosting.

Después de desplegar: Supabase → **Authentication → URL Configuration** → pon tu URL pública en **Site URL** y en **Redirect URLs**.

## 5. Conectar la app Flutter

| # | Acción |
|---|--------|
| 1 | Abre tu agente de IA dentro de `DreamPulse-Project` |
| 2 | Pega todo `PROMPT_AGENTE_APP.md` (ya trae tu URL y key) |
| 3 | `flutter run` |
| 4 | Entra en la app con **el mismo correo** que en la web |
| 5 | Registra una noche en la app → aparece en la web con el aviso *Datos nuevos desde tu app* |

## 6. Problemas comunes

| Síntoma | Solución |
|---------|----------|
| `relation "profiles" does not exist` | No corriste `schema.sql` (paso 1) |
| `new row violates row-level security` | Cierra sesión y vuelve a entrar; en la app envía `user_id` = id del usuario |
| Pide confirmar correo | Desactiva *Confirm email* |
| La web no se actualiza sola | Vuelve a correr la sección 7 de `schema.sql` (Realtime) |
| `ng` no se reconoce | Usa `npm start` en vez de `ng serve` |
| Falla `npm install` | Revisa Node 20/22 y borra `node_modules` y `package-lock.json` |

## Estructura

```
src/
├── environments/environment.ts   ← URL y publishable key
├── app/
│   ├── core/    util.ts, supabase.service.ts, data.service.ts (CRUD + realtime), auth.guard.ts
│   └── pages/   login, shell, resumen, registrar, historial, reloj, metas, consejos
└── styles.css
supabase/schema.sql
PROMPT_AGENTE_APP.md
```

## Contrato de datos (web y app)

| Campo | Regla |
|-------|-------|
| `sleep_date` | Fecha **local** del día en que despiertas (`YYYY-MM-DD`) |
| `bedtime`, `wake_time` | ISO 8601 en **UTC** |
| Una noche por día | `unique(user_id, sleep_date)` → usar **upsert** |
| `duration_minutes` | Lo calcula Supabase |
| Puntaje | `min(duración/meta,1)*60 + calidad/5*40` |
