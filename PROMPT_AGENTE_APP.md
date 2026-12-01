# Prompt para tu agente de IA (pégalo completo en Cursor / VS Code)

> Ya trae tu URL y tu publishable key. Antes de usarlo, ejecuta `supabase/schema.sql` en Supabase (SQL Editor).
> Abre el agente **dentro de la carpeta del proyecto Flutter** (`DreamPulse-Project`).
> Copia también `supabase/schema.sql` a la carpeta `docs/` de la app para que lo tenga como referencia.

---

## PROMPT

Eres un desarrollador Flutter senior. Trabaja sobre mi proyecto Flutter **DreamPulse** (monitoreo del sueño) que ya existe. Tiene: Provider, base local con **Hive sin generadores de código**, wearable simulado + BLE, estadísticas con fl_chart y recordatorios. Mi objetivo es **conectarlo a Supabase** para que comparta datos en tiempo real con la página web de DreamPulse, que ya está hecha y usa el mismo proyecto Supabase.

**No rompas lo que ya funciona.** No cambies el diseño existente salvo lo necesario para agregar el acceso a cuenta y un indicador de sincronización. Primero lee el proyecto, dime en 5 líneas cómo está organizado y luego implementa.

### 1. Credenciales
- URL: `https://wrokqyzsfvjayknnszzv.supabase.co`
- Publishable key: `sb_publishable_6AmJzNijGAEQdRnbjxivTw_w-ojPy8r` (publishable key; es pública, la protege RLS)
- Guárdalas en `lib/core/supabase_config.dart` como constantes. Nunca uses la `service_role`.

### 2. Dependencias
- Agrega `supabase_flutter` (última versión estable) con `flutter pub add supabase_flutter`.
- Agrega `connectivity_plus` solo si hace falta para detectar conexión; si no, usa try/catch.
- Android: confirma que `android/app/src/main/AndroidManifest.xml` tenga `<uses-permission android:name="android.permission.INTERNET"/>`.
- En `main()`: `WidgetsFlutterBinding.ensureInitialized()`, `await Hive.initFlutter()` (como ya esté) y luego `await Supabase.initialize(url: ..., anonKey: ...)`.

### 3. Base de datos remota (ya existe, NO la modifiques)
Tablas en `public`, con RLS por `user_id = auth.uid()`:

**profiles**: `id` (uuid = auth user), `display_name`, `goal_hours` (numeric, default 8), `target_bedtime` (time), `target_wake` (time).

**sleep_logs**: `id` (uuid), `user_id` (default auth.uid()), `sleep_date` (date), `bedtime` (timestamptz), `wake_time` (timestamptz), `duration_minutes` (int, **lo calcula el servidor, no lo envíes**), `quality` (1 a 5), `mood` (`descansado` | `normal` | `cansado` | `irritable`), `notes`, `source` (`web` | `app` | `wearable`), `avg_heart_rate`, `created_at`, `updated_at`. Restricción única `(user_id, sleep_date)`.

**wearable_readings**: `id` (uuid), `user_id`, `recorded_at` (timestamptz), `heart_rate` (20 a 250), `movement` (numeric), `spo2` (50 a 100), `device_name`, `source`.

### 4. Reglas del contrato de datos (obligatorias)
- `sleep_date` = fecha **local** del día en que el usuario se despierta, formato `YYYY-MM-DD`.
- `bedtime` y `wake_time` = `DateTime.toUtc().toIso8601String()`. Si la hora de dormir es mayor o igual a la de despertar, `bedtime` es del día anterior.
- Una noche por día: usar **upsert** con `onConflict: 'user_id,sleep_date'`.
- `source`: `'app'` para registros manuales hechos en la app, `'wearable'` para los que vienen del reloj.
- Puntaje de sueño (idéntico al de la web): `round(min(duracionMin / (goalHours*60), 1) * 60 + (quality / 5) * 40)`. Si `quality` es null usa 3.
- Valida antes de enviar: duración entre 30 min y 20 h, calidad 1 a 5.

### 5. Autenticación
- Si ya existe una pantalla de login/registro (Práctica 5, login seguro con validaciones), **reutilízala** y conéctala a `Supabase.instance.client.auth` (`signUp`, `signInWithPassword`, `signOut`). Si no existe, créala con el mismo estilo visual de la app: correo, contraseña mínimo 6 caracteres, validaciones y mensajes claros en español.
- Al registrarse envía `data: {'display_name': nombre}` en `signUp`.
- La sesión debe persistir: al abrir la app, si hay `currentSession` entra directo a Home; si no, a Login.
- Agrega un botón **Cerrar sesión** en Ajustes/Perfil.
- Traduce los errores comunes de Supabase a español (credenciales inválidas, correo ya registrado, sin conexión).
- Debe usarse **el mismo correo y contraseña que en la web**.

### 6. Sincronización offline-first
Hive sigue siendo la base local y la app debe funcionar sin internet.
- Agrega a los registros locales de sueño los campos `remoteId` (String?) y `synced` (bool) **sin usar generadores** (mantén el mismo estilo de adaptadores/mapas que ya uso).
- Crea `lib/services/sync_service.dart` con:
  - `pushPending()`: sube los registros con `synced == false` usando upsert y los marca como sincronizados.
  - `pullRemote()`: descarga `sleep_logs` y `wearable_readings` del usuario y los fusiona en Hive. Si hay conflicto en la misma `sleep_date`, gana el de `updated_at` más reciente.
  - `syncAll()`: ejecuta push y luego pull.
- Ejecuta `syncAll()` al iniciar sesión, al abrir la app, tras guardar/editar/borrar un registro y con un botón/gesto de actualizar.
- Borrados: si se borra un registro con `remoteId`, bórralo también en Supabase (si no hay internet, déjalo en una cola de borrados pendientes).
- Lecturas del wearable (simulado o BLE): guárdalas en Hive y súbelas en lotes (`insert` con lista) cada 30 s o 20 lecturas, lo que ocurra primero. Incluye `device_name`. Al terminar una sesión de sueño con wearable, guarda el promedio en `avg_heart_rate` y usa `source: 'wearable'`.
- Maneja errores con try/catch: nunca bloquees la UI ni cierres la app si falla la red.

### 7. Tiempo real (web → app)
- Suscríbete con `client.channel('dp-${userId}').onPostgresChanges(...)` a `sleep_logs` y `wearable_readings` filtrando `user_id`.
- Cuando llegue un cambio, ejecuta `pullRemote()` y refresca el estado de Provider.
- Cancela la suscripción al cerrar sesión.

### 8. Perfil y metas
- Lee `profiles.goal_hours`, `target_bedtime` y `target_wake` y úsalos como meta en estadísticas y recordatorios.
- Si el usuario cambia su meta en la app, actualiza `profiles` con `update(...).eq('id', userId)`.

### 9. Interfaz mínima a agregar
- Pantalla/sección **Cuenta**: correo, nombre, estado de sincronización (“Sincronizado hace X min” / “N pendientes”), botón **Sincronizar ahora** y **Cerrar sesión**.
- Un indicador pequeño de sincronización en el Home.
- Mensajes con `SnackBar` en español.

### 10. Entregables y pruebas
1. Lista los archivos creados o modificados.
2. Actualiza el README con una sección **Conexión con Supabase** (pasos para poner URL y key).
3. Corre `flutter analyze` y corrige errores.
4. Dame una **checklist de pruebas manuales**:
   - Crear cuenta en la app, ver el perfil en Supabase.
   - Registrar una noche en la app, verla en la web.
   - Editar esa noche en la web, verla actualizada en la app.
   - Apagar internet, registrar una noche, prender internet y comprobar que se sube sola.
   - Cerrar sesión y entrar con otro usuario: no debe ver datos del anterior.
5. No agregues paquetes innecesarios ni generadores de código.

Empieza leyendo el proyecto y luego implementa por pasos, avisando al terminar cada uno.

---

## Si algo falla, pídele esto al agente

- “Muéstrame el error exacto y la línea. Corrígelo sin cambiar el contrato de datos.”
- “El upsert falla con RLS: verifica que se envíe `user_id` = `auth.currentUser!.id` y que haya sesión activa.”
- “La fecha se guarda un día corrido: revisa que `sleep_date` use la fecha local y `bedtime`/`wake_time` usen UTC.”
