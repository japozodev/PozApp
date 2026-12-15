# PozApp — Documentación Técnica

## Índice

1. [Descripción general](#1-descripción-general)
2. [Arquitectura](#2-arquitectura)
3. [Estructura de ficheros](#3-estructura-de-ficheros)
4. [Backend — api.php](#4-backend--apiphp)
5. [Frontend — Secciones y funcionalidades](#5-frontend--secciones-y-funcionalidades)
6. [Funcionalidades transversales](#6-funcionalidades-transversales)
7. [Android nativo](#7-android-nativo)
8. [Despliegue](#8-despliegue)
9. [Seguridad](#9-seguridad)
10. [Notas de desarrollo](#10-notas-de-desarrollo)

---

## 1. Descripción general

**PozApp** es una aplicación Android personal para gestión doméstica. Desarrollada como WebView nativa con Capacitor, corre localmente en el dispositivo y sincroniza datos con un backend PHP propio en `japozo.dev/app`.

**Secciones:**

| Sección | Función |
|---|---|
| Menú semanal | Planificador de comidas y cenas por semana ISO |
| Lista de compra | Multi-supermercado con sincronización en tiempo real |
| Timers | Temporizadores simples, Tabata, Pomodoro, Intervalos, Cronómetro |
| Tareas | Lista de tareas con prioridades y fechas |
| Checklist | Listas independientes por categoría (camping, fin de semana, vacaciones) |
| Pelis y series | Registro de películas/series con nota y plataforma |
| Datos | Fichas personales cifradas con AES-256-GCM |
| Recetario | Recetas con ingredientes y preparación |
| Restaurantes | Sitios para comer (Merenderos/Restaurantes) con enlace a Google Maps |

**Versión APK actual:** 1.9  
**Paquete Android:** `dev.japozo.app`  
**Servidor:** `https://japozo.dev/app/` (Plesk)

---

## 2. Arquitectura

```
┌─────────────────────────────────┐
│         Android APK             │
│  Capacitor 8 + WebView          │
│                                 │
│  ┌─────────────────────────┐    │
│  │  HTML + CSS + JS vanilla│    │
│  │  (app/www/)             │    │
│  └────────────┬────────────┘    │
│               │ apiFetch()      │
│  ┌────────────┴────────────┐    │
│  │  Plugins nativos        │    │
│  │  LocalNotifications     │    │
│  │  ScreenOrientation      │    │
│  │  KeepAwake              │    │
│  │  StatusBar              │    │
│  └─────────────────────────┘    │
└──────────────┬──────────────────┘
               │ HTTPS + X-App-Token
┌──────────────▼──────────────────┐
│         japozo.dev/app          │
│  api.php (PHP nativo)           │
│  data-*.json (persistencia)     │
│  semanas/ (histórico menús)     │
└─────────────────────────────────┘
```

**Stack:**
- Frontend: HTML5 + CSS3 + JavaScript vanilla (sin frameworks)
- Backend: PHP nativo, Apache, Plesk
- Persistencia: Ficheros JSON en servidor + localStorage para token y preferencias
- Android: Capacitor 8.3.1, Gradle, JDK 21, Android Studio
- Cifrado: Web Crypto API (AES-256-GCM + PBKDF2)

---

## 3. Estructura de ficheros

```
PozApp/
├── api.php                  # Backend único (todos los endpoints)
├── config.php               # TOKEN_HASH (no versionado)
├── config.example.php       # Plantilla de configuración
├── .htaccess                # CORS y bloqueo de ficheros sensibles
├── .gitignore               # Excluye config.php, data-*.json, semanas/
├── README.md
├── documentacion.md         # Este fichero
├── NEWICONS/                # Iconos fuente de las secciones en alta resolución
├── semanas/                 # menus-YYYY-Www.json (no versionados)
├── data-compra.json         # Lista de compra (no versionado)
├── data-pelis.json          # Películas/series (no versionado)
├── data-tareas.json         # Tareas (no versionado)
├── data-datos.json          # Fichas cifradas (no versionado)
├── data-checklist.json      # Checklists (no versionado)
├── data-recetario.json      # Recetas (no versionado)
├── data-restaurantes.json   # Restaurantes (no versionado)
└── app/                     # Proyecto Android (Capacitor)
    ├── capacitor.config.json
    ├── package.json
    ├── www/                 # Código fuente web (servido por WebView)
    │   ├── index.html       # HTML único (~570 líneas)
    │   ├── js/app.js        # Toda la lógica (~2300 líneas)
    │   ├── css/app.css      # Estilos con variables CSS
    │   ├── audio/           # Efectos de sonido
    │   │   ├── alarm.mp3
    │   │   ├── beep.mp3
    │   │   ├── countdown.mp3
    │   │   ├── work-end.mp3
    │   │   ├── rest-end.mp3
    │   │   ├── descanso.mp3
    │   │   └── pozo.mp3     # Easter egg (logo)
    │   ├── img/             # Iconos PNG de secciones
    │   └── manifest.json    # Manifest PWA
    └── android/
        └── app/src/main/
            ├── java/dev/japozo/app/MainActivity.java
            ├── AndroidManifest.xml
            └── res/raw/alarm.mp3   # Copia para notificaciones nativas
```

---

## 4. Backend — api.php

### Autenticación

Todas las peticiones requieren el header `X-App-Token` con la clave de acceso. El servidor valida con `password_verify()` contra `TOKEN_HASH` definido en `config.php`.

CORS permitido para: `https://japozo.dev`, `capacitor://localhost`, `http://localhost`, `https://localhost`.

### Endpoints

Un único fichero `api.php`. La acción se pasa por query string: `?action=X`.

| Acción | GET | POST |
|---|---|---|
| `menu` | Devuelve menú de la semana (`?week=YYYY-Www`) | Guarda menú de la semana |
| `compra` | Devuelve lista de compra | Guarda lista de compra |
| `pelis` | Devuelve películas/series | Guarda películas/series |
| `tareas` | Devuelve tareas | Guarda tareas |
| `datos` | Devuelve fichas cifradas | Guarda fichas cifradas |
| `checklist` | Devuelve checklists | Guarda checklists |
| `recetario` | Devuelve recetas | Guarda recetas |
| `restaurantes` | Devuelve sitios para comer | Guarda sitios para comer |

**Validaciones:**
- Semana ISO: `^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$`
- Payload máximo: 512 KB (error 413 si se supera)
- Limpieza automática de menús con más de 30 días de antigüedad

### Estructura de datos JSON

**data-compra.json**
```json
{
  "items": [
    {
      "id": 1,
      "name": "Leche",
      "super": "general|alimerka|mercadona|lidl",
      "comprado": false,
      "compradoAt": null
    }
  ]
}
```

**semanas/menus-YYYY-Www.json**
```json
{
  "lunes":   { "comida": "Paella", "cena": "Sopa" },
  "martes":  { "comida": "", "cena": "" },
  "miercoles": { "comida": "", "cena": "" },
  "jueves":  { "comida": "", "cena": "" },
  "viernes": { "comida": "", "cena": "" },
  "sabado":  { "comida": "", "cena": "" },
  "domingo": { "comida": "", "cena": "" }
}
```

**data-tareas.json**
```json
{
  "pendiente": [
    {
      "texto": "Limpiar cocina",
      "fecha": "2024-06-15",
      "urgencia": "alta|media|baja|ninguna"
    }
  ],
  "eliminados": []
}
```

**data-datos.json** (contenido cifrado AES-256-GCM)
```json
{
  "cifrado": "<base64>",
  "salt": "<hex 16 bytes>",
  "iv": "<hex 12 bytes>"
}
```
El payload descifrado contiene:
```json
{
  "fichas": [
    {
      "nombre": "Nombre Apellidos",
      "dni": "12345678X",
      "nss": "123456789",
      "tarjeta": "1234",
      "foto": "data:image/jpeg;base64,..."
    }
  ]
}
```

**data-recetario.json**
```json
{
  "items": [
    {
      "nombre": "Tortilla de patata",
      "ingredientes": "4 huevos\nPatatas\nCebolla",
      "preparacion": "Pelar y freír las patatas..."
    }
  ]
}
```

**data-checklist.json**
```json
{
  "items": [
    {
      "id": 1,
      "name": "Tienda de campaña",
      "cat": "camping|finSemana|vacaciones",
      "hecho": false,
      "hechoAt": null
    }
  ]
}
```

**data-restaurantes.json**
```json
{
  "items": [
    {
      "id": 1,
      "nombre": "Casa Pepe",
      "url": "https://maps.app.goo.gl/...",
      "zona": "Gijón",
      "nota": "Recomendado por...",
      "cat": "merendero|restaurante"
    }
  ]
}
```

---

## 5. Frontend — Secciones y funcionalidades

### 5.1 Home

Grid 2×4 con botones de acceso a las 8 primeras secciones, más un 9º botón a ancho completo (Restaurantes). Cada botón tiene un badge dinámico que muestra información relevante de la sección.

| Sección | Badge |
|---|---|
| Compra | N.º items pendientes (global) |
| Timers | `▶` si hay algún timer activo |
| Tareas | N.º tareas pendientes |
| Checklist | N.º items pendientes (total categorías) |
| Pelis | N.º total películas en lista |
| Recetario | N.º recetas guardadas |
| Restaurantes | N.º sitios guardados |

**Funciones clave:**
```javascript
goTo(view)             // Navega entre vistas con animación fade+slide
actualizarHomeBadges() // Recalcula y pinta todos los badges
pozoTap()              // Easter egg: reproduce audio al tocar el logo
```

### 5.2 Menú semanal

Planificador de comidas y cenas para cada día de la semana. Navega entre semanas ISO (YYYY-Www) y destaca el día actual.

```javascript
renderMenu()           // Renderiza 7 días con campos comida/cena
cambiarSemana(n)       // Navega ±n semanas
irSemanaActual()       // Salta a semana actual
guardarMenu()          // POST a API (validación ISO previa)
limpiarMenu()          // Limpia todos los campos de la semana actual
```

**Estado interno:**
```javascript
menuActual = {
  lunes:    { comida: '', cena: '' },
  martes:   { comida: '', cena: '' },
  // ...
  domingo:  { comida: '', cena: '' }
}
semanaViendo = 'YYYY-Www'
```

### 5.3 Lista de compra

Lista multi-supermercado con cuatro vistas: global, Alimerka, Mercadona y Lidl. Sincronización automática cada 3 segundos entre dispositivos.

```javascript
anyadirItem()                 // Añade item con detección de duplicados
eliminarItem(id, e)           // Marca como comprado + confetti
recuperarItem(id)             // Deshace el comprado
borrarDefinitivo(id)          // Borrado tras mantener pulsado 700ms
renderCompra()                // Renderiza pendientes/comprados
pollCompra()                  // Polling cada 3s (solo si vista activa)
itemsForSuper(superId)        // Filtra items de un supermercado
```

**Estado:**
```javascript
compra = {
  items: [{ id, name, super, comprado, compradoAt }]
}
```

**Detalles:**
- Sugerencias al escribir basadas en items anteriores
- Detección de duplicados por supermercado (general + específico)
- Ordenamiento: pendientes alfabético, comprados por fecha desc
- Polling hash-based: solo recarga si hubo cambios reales

### 5.4 Timers

Sistema de temporizadores con múltiples modos y soporte para funcionar con pantalla bloqueada y en modo silencio.

**Tipos de timer:**

| Tipo | Descripción |
|---|---|
| Simple | Presets de 1/5/10/20 min o valor personalizado. Múltiples simultáneos |
| Tabata | 8 rondas × (20s trabajo + 10s descanso) + 60s super-descanso |
| Pomodoro | Configurable: minutos trabajo + minutos descanso |
| Intervalos | Configurable: ejercicio, descanso, rondas, super-descanso |
| Comida | Cronómetro (cuenta hacia arriba), alarma a los 30 min |

**Funciones principales:**
```javascript
iniciarTimer(type, totalSecs, nombre) // Inicia timer complejo
iniciarTimerPreset(secs)              // Preset simple (1/5/10/20 min)
iniciarTimerCustom()                  // Custom desde input
iniciarPomodoro()                     // Setup y arranque Pomodoro
iniciarIntervalos()                   // Setup y arranque Intervalos
pausarTimer()                         // Pausa/reanuda timer complejo
reiniciarTimer()                      // Reset al inicio
detenerTimer()                        // Cancela timer complejo
pararAlarma()                         // Detiene alarma del timer complejo
_pararAlarmaSimple(id)               // Detiene alarma de timer simple
_detenerSimpleTimer(id)              // Cancela timer simple
_pausarSimpleTimer(id)               // Pausa/reanuda timer simple
toggleTimerLandscape()               // Bloquea/desbloquea modo horizontal
_tick()                              // Tick cada 250ms
```

**Sonidos por evento:**

| Sonido | Evento |
|---|---|
| `countdown.mp3` | 5s de cuenta atrás al inicio |
| `work-end.mp3` | Fin de fase de ejercicio |
| `rest-end.mp3` | Fin de fase de descanso |
| `descanso.mp3` | Inicio de super-descanso (Tabata) |
| `beep.mp3` | Fin de timer simple en primer plano |
| `alarm.mp3` | Fin de todas las rondas / fin de timer simple (alarma principal) |

**Comportamiento con pantalla bloqueada:**
- Al iniciar un timer simple, se programa una notificación local en Android para la hora de fin
- Cuando la notificación dispara (`TimedNotificationPublisher.onReceive`):
  - Si el móvil está en silencio o vibración: reproduce `alarm.mp3` directamente via `MediaPlayer` con `USAGE_ALARM` + `FLAG_AUDIBILITY_ENFORCED`, forzando `RINGER_MODE_NORMAL` temporalmente
  - Si el móvil está en modo normal y la app está en primer plano: el JS maneja el sonido (evita doble reproducción)
  - Mantiene `PARTIAL_WAKE_LOCK` durante la reproducción

**Canal de notificaciones:**
- ID: `timer_alarm_v3`
- Importancia: HIGH
- AudioAttributes: `USAGE_ALARM`
- `bypassDnd: true` (requiere `ACCESS_NOTIFICATION_POLICY`)

### 5.5 Tareas

Lista de tareas con cuatro niveles de urgencia, fecha opcional y confirmación por pulsación larga.

```javascript
anyadirTarea()           // Añade tarea: texto + urgencia + fecha
completarTarea(i, e)     // Marca como hecha + confetti
recuperarTarea(i)        // Deshace completado
borrarTareaDefinitivo(i) // Borrado tras mantener 700ms
renderTareas()           // Renderiza pendientes/hechas
```

**Urgencias:** `alta` (rojo) · `media` (naranja) · `baja` (amarillo) · `ninguna` (gris)

### 5.6 Checklist

Tres listas independientes por categoría, pensadas para preparar equipaje o provisiones.

**Categorías:** Camping 🏕 · Fin de semana 🏠 · Vacaciones ✈

```javascript
anyadirCheckItem(catId)    // Añade item a categoría
eliminarCheckItem(id, e)   // Marca como hecho (con confetti si se completa la lista)
maletaTerminada(catId)     // Resetea todos los hechos de la categoría
renderChecklistCat(catId)  // Renderiza una categoría
```

Cada categoría es completamente independiente: los items no se comparten entre categorías.

### 5.7 Películas y series

Registro personal de películas y series pendientes o vistas.

```javascript
anyadirPeli()    // Añade: título, nota (0-10), plataforma
editarPeli(i)    // Activa edición inline
guardarPeli(i)   // Confirma cambios
borrarPeli(i)    // Elimina
renderPelis()    // Renderiza lista completa
```

**Campos:** Título (obligatorio) · Nota (opcional, libre) · Plataforma (opcional)

### 5.8 Datos personales cifrados

Fichas con información personal sensible. El cifrado es completamente client-side: el servidor solo almacena el blob cifrado.

**Campos de ficha:**
- Nombre y apellidos
- DNI
- N.º Astursalud
- Tarjeta ciudadana
- Foto (redimensionada a 96px, JPEG 0.6)

**Flujo de cifrado:**
1. Usuario introduce PIN de 6 dígitos
2. Se deriva clave con PBKDF2 (600.000 iteraciones, SHA-256, salt de 16 bytes random)
3. Datos cifrados con AES-256-GCM (IV de 12 bytes random)
4. Se envía al servidor el envelope `{ cifrado, salt, iv }` (en base64/hex)

**Funciones principales:**
```javascript
abrirDatos()            // Solicita PIN y descifra
pinDigit(d)             // Input dígito a dígito (6 dígitos)
pinSubmit()             // Valida PIN y descifra/configura
cifrarDatos(pin, obj)   // AES-256-GCM encrypt → envelope JSON
descifrarDatos(pin, env)// AES-256-GCM decrypt → objeto JS
derivarClave(pin, salt) // PBKDF2 → CryptoKey
cerrarDatos()           // Limpia datosPlaintext de memoria
anyadirFicha()          // Nueva ficha vacía
editarFicha(fi)         // Activa edición inline
guardarFicha(fi)        // Confirma cambios + cifra + guarda en servidor
borrarFicha(idx)        // Elimina ficha (confirm previo)
cambiarFoto(fi)         // Carga imagen, la redimensiona y la incrusta en base64
```

**Sin recuperación de PIN.** Si se pierde, los datos son irrecuperables (diseño intencional).

### 5.9 Recetario

Recetario personal con vista acordeón.

```javascript
anyadirReceta()       // Nombre + ingredientes (multiline) + preparación (multiline)
editarReceta(i)       // Activa edición inline
guardarReceta(i)      // Confirma cambios
cancelarReceta(i)     // Cancela sin guardar
borrarReceta(i)       // Elimina
toggleReceta(i)       // Expande/contrae ingredientes y preparación
renderRecetario()     // Renderiza lista con acordeón
```

### 5.10 Restaurantes

Directorio de sitios para comer con dos categorías independientes (Merenderos 🌳 · Restaurantes 🍽), pensado para guardar recomendaciones. Cada sitio guarda nombre, enlace de Google Maps, zona y nota. Tocar un sitio abre su ficha en la app de Google Maps.

```javascript
anyadirRestaurante(catId)   // Añade sitio: nombre + url + zona + nota
abrirRestaurante(id)        // window.open del enlace (abre Google Maps)
editarRestaurante(id)       // Edición inline
guardarRestaurante(id)      // Confirma cambios
borrarRestaurante(id)       // Elimina (confirm previo)
renderRestCat(catId)        // Renderiza una categoría
goToRestCat(catId)          // Navega a categoría y aplica share pendiente
```

**Compartir desde Google Maps:** la app está registrada como destino del menú Compartir de Android (`ACTION_SEND` text/plain). Al compartir un sitio desde Maps, `MainActivity.handleShareIntent()` entrega el texto al JS (`window.pozoReceiveShare`), que extrae nombre y URL, navega a la sección Restaurantes y muestra un banner para elegir categoría; al elegirla, el formulario queda prellenado y solo hay que pulsar Añadir.

---

## 6. Funcionalidades transversales

### 6.1 Autenticación

```javascript
APP_TOKEN                // Clave guardada en localStorage
pedirToken()             // Prompt inicial si no existe token
authHeaders()            // Construye headers con X-App-Token
apiFetch(url, opts)      // Wrapper con mutex anti-doble-prompt en 401
```

El `apiFetch` incluye un mutex (`_tokenRefreshing` + cola de promesas) para que si varios requests paralelos reciben 401 simultáneamente, solo se muestre un prompt de token y se reintentan todos al resolverse.

### 6.2 Temas visual

```javascript
temaActual()             // 'dark' | 'light' (media query + localStorage)
toggleTheme()            // Alterna y persiste en localStorage
aplicarThemeColorMeta()  // Actualiza <meta name="theme-color">
```

Variables CSS principales:
```css
--bg           /* fondo principal */
--surface      /* tarjetas y paneles */
--ink          /* texto principal */
--ink-soft     /* texto secundario */
--accent       /* color de acento (azul cyan) */
--border       /* bordes */
```

Cada sección tiene su propio color definido como variable CSS (ej: `--pelis`, `--tareas`, `--camping`, `--alimerka`, etc.).

### 6.3 Navegación

```javascript
goTo(view)                  // Cambia de vista con animación
animateButtonToHeader()     // Animación de botón de home a header de sección
```

La navegación es SPA (Single Page Application): se muestra/oculta divs, sin recarga de página. La transición usa `fadeSlideIn` (0.22s ease).

### 6.4 Utilidades

```javascript
toast(msg)                  // Notificación flotante (2.2s)
escHtml(str)                // Escapa HTML para prevenir XSS
confetti(e)                 // 28 partículas en la posición del click
bigConfetti(msg)            // 110 partículas desde 5 puntos de emisión
isoWeek(date)               // Calcula semana ISO de una fecha
semanaActual()              // Semana ISO de hoy (YYYY-Www)
lunesDeSemana(isoStr)       // Fecha del lunes de una semana ISO
formatSemana(isoStr)        // "15 may – 21 may"
sumarSemanas(isoStr, n)     // Avanza/retrocede n semanas
formatFecha(iso)            // "DD/MM/YYYY"
_fmtTime(secs)              // "MM:SS"
_fmtTimeHMS(secs)           // "HH:MM:SS"
resizeFoto(file, max)       // Redimensiona imagen a max px → base64 JPEG 0.6
```

### 6.5 Gestos

- **Pulsación larga 700ms:** Borrado definitivo (compra, tareas, checklist). Uso de `pointerdown` + timeout + confirmación `confirm()` antes de ejecutar.
- **Click simple:** Completar/marcar item.

---

## 7. Android nativo

### 7.1 Permisos (AndroidManifest.xml)

| Permiso | Para qué |
|---|---|
| `INTERNET` | Llamadas a la API |
| `WAKE_LOCK` | Mantener CPU activa durante timers |
| `POST_NOTIFICATIONS` | Notificaciones locales al finalizar timer |
| `RECEIVE_BOOT_COMPLETED` | Restaurar alarmas tras reinicio |
| `SCHEDULE_EXACT_ALARM` | Alarmas exactas (Android 12+) |
| `USE_EXACT_ALARM` | Alarmas exactas sin prompt de usuario (Android 13+) |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | Evitar que el sistema mate el proceso |
| `ACCESS_NOTIFICATION_POLICY` | `setBypassDnd(true)` en el canal |
| `MODIFY_AUDIO_SETTINGS` | Forzar `RINGER_MODE_NORMAL` al sonar alarma |

### 7.2 MainActivity.java

En `onCreate()` realiza tres tareas (y en `onNewIntent()` la tercera):

1. **Exención de optimización de batería:** Lanza `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` si no está ya exento. Necesario para que los timers funcionen en segundo plano.

2. **Canal de notificaciones para alarmas:**
   - Borra el canal `timer_alarm_v2` (creado sin `USAGE_ALARM`, inmutable una vez existente)
   - Crea `timer_alarm_v3` con `AudioAttributes.USAGE_ALARM` + `FLAG_AUDIBILITY_ENFORCED`
   - `setBypassDnd(true)` para modo No Molestar
   - Sonido: `res/raw/alarm.mp3`

3. **Share target (sección Restaurantes):** `handleShareIntent()` procesa `ACTION_SEND` text/plain (compartir desde Google Maps). Combina `EXTRA_SUBJECT` + `EXTRA_TEXT` y lo entrega al WebView con `evaluateJavascript` llamando a `window.pozoReceiveShare(texto)`. En arranque en frío reintenta cada 400 ms (máx ~16 s) hasta que el JS devuelve `'ok'`. El `intent-filter` correspondiente está en `AndroidManifest.xml`.

> **Nota importante sobre canales Android:** Los canales de notificación son inmutables una vez creados — Android ignora actualizaciones de sonido e importancia. Si en el futuro se necesita modificar el canal, hay que usar un nuevo ID (ej: `timer_alarm_v4`) y borrar el anterior en `MainActivity`.

### 7.3 TimedNotificationPublisher (plugin parcheado)

El fichero `node_modules/@capacitor/local-notifications/android/src/main/java/.../TimedNotificationPublisher.java` está modificado y commiteado en el repo (forzado con `git add -f`) para añadir reproducción directa de audio en el `BroadcastReceiver`.

**Lógica al dispararse la alarma:**

```
¿Móvil en silencio o vibración?
  ├── Sí → playAlarmOverridingSilent()
  └── No → ¿App en primer plano?
              ├── Sí → JS maneja el sonido (evita doble reproducción)
              └── No → playAlarmOverridingSilent()
```

**`playAlarmOverridingSilent()`:**
1. Guarda `ringerMode` y `alarmVolume` actuales
2. `setRingerMode(RINGER_MODE_NORMAL)` — fuerza audio encendido
3. `setStreamVolume(STREAM_ALARM, max)` — volumen de alarma al máximo
4. Reproduce `alarm.mp3` via `MediaPlayer` con `USAGE_ALARM` + `FLAG_AUDIBILITY_ENFORCED`
5. Adquiere `PARTIAL_WAKE_LOCK` (30s máx) para que la reproducción no se corte
6. Al terminar (`OnCompletionListener`): restaura `ringerMode` y `alarmVolume` originales, libera WakeLock

> **Nota:** Este fichero se perderá si se ejecuta `npm install` con una versión nueva del paquete `@capacitor/local-notifications`. En ese caso, reaplicar los métodos `playAlarmOverridingSilent()` e `isAppInForeground()`.

### 7.4 Plugins Capacitor

| Plugin | Versión | Uso |
|---|---|---|
| `@capacitor/local-notifications` | 8.0.2 | Notificaciones al terminar timers (con pantalla bloqueada) |
| `@capacitor/status-bar` | 8.0.2 | Color de barra de estado (#1a1a2e) |
| `@capacitor/screen-orientation` | 8.0.1 | Bloquear landscape en timers |
| `@capgo/capacitor-keep-awake` | 8.1.10 | Wake lock durante timers activos |
| `@capacitor/splash-screen` | 8.0.1 | Splash de arranque (1.5s, fondo oscuro) |

### 7.5 Capacitor config

```json
{
  "appId": "dev.japozo.app",
  "appName": "PozApp",
  "webDir": "www",
  "plugins": {
    "SplashScreen": {
      "launchShowDuration": 1500,
      "backgroundColor": "#1a1a2e",
      "showSpinner": false,
      "autoHide": true
    },
    "LocalNotifications": {
      "smallIcon": "ic_launcher",
      "iconColor": "#00d4ff"
    }
  }
}
```

### 7.6 Compilación APK

```bash
cd app
npm install
git checkout -- node_modules   # npm pisa el plugin parcheado (ver 7.3)

# 1. Sincronizar assets web al proyecto Android
npx cap sync android

# 2. Compilar (requiere JDK 21 de Android Studio)
JAVA_HOME="/path/to/Android Studio/jbr" \
  ./android/gradlew -p android assembleDebug

# 3. El APK resultante queda en:
# android/app/build/outputs/apk/debug/app-debug.apk
```

Para limpiar caché de Gradle antes de compilar (recomendado tras cambios en plugins Java):
```bash
JAVA_HOME="..." ./android/gradlew -p android clean assembleDebug
```

---

## 8. Despliegue

### 8.1 Servidor PHP

El servidor solo necesita PHP y Apache. No hay base de datos.

```bash
# 1. Subir a japozo.dev/app/ (via FTP/Plesk):
#    api.php, config.php, .htaccess
#    (los data-*.json y semanas/ ya existen en producción)

# 2. Generar hash de la clave de acceso
php -r "echo password_hash('TU_CLAVE', PASSWORD_BCRYPT);"

# 3. config.php
<?php
define('TOKEN_HASH', '$2y$10$...');  // Hash generado arriba

# 4. Verificar permisos de escritura en data-*.json y semanas/
```

**Ficheros en el servidor (japozo.dev/app/):**
```
api.php
config.php          ← no versionado
.htaccess
data-compra.json    ← no versionados
data-pelis.json
data-tareas.json
data-datos.json
data-checklist.json
data-recetario.json
data-restaurantes.json
semanas/            ← histórico de menús, no versionado
```

### 8.2 APK en el dispositivo

La APK se instala directamente (sideload). No está en Google Play.

1. Compilar la APK (ver 7.6) y pasarla al dispositivo
2. Activar "Instalar apps de fuentes desconocidas" en ajustes
3. Abrir el fichero APK e instalar
4. En el primer arranque, conceder permisos de notificaciones y optimización de batería

---

## 9. Seguridad

### Threat model

App privada para uso personal de 2 personas. La URL no es pública. Las decisiones de seguridad están tomadas en consecuencia: no hay rate limiting, no hay auto-lock, no hay CSP estricta.

### Medidas implementadas

| Capa | Medida |
|---|---|
| API | Token bcrypt en header, CORS restringido a dominios propios |
| Datos sensibles | AES-256-GCM client-side. El servidor nunca ve los datos en claro |
| Derivación de clave | PBKDF2, 600.000 iteraciones, SHA-256, salt único por cifrado |
| Frontend | `escHtml()` en todos los renders para prevenir XSS |
| Servidor | `.htaccess` bloquea acceso directo a `data-*.json` y `config.php` |
| Git | `config.php` y `data-*.json` en `.gitignore` |

### Lo que NO hay (intencional)

- Sin rate limiting en API (solo 2 usuarios conocidos)
- Sin auto-lock en sección Datos (decisión consciente de usabilidad)
- Sin recuperación de PIN (si se pierde, los datos son irrecuperables)

---

## 10. Notas de desarrollo

### Convenciones de código

- **JavaScript vanilla**, sin TypeScript ni bundler. Todo en un único `app.js`.
- **Funciones nombradas** por sección: `renderCompra()`, `guardarMenu()`, `anyadirTarea()`, etc.
- **Prefijo `_`** para funciones internas de timers: `_tick()`, `_renderTimer()`, `_scheduleTimerNotif()`.
- **Estado global** por sección: `compra`, `tareas`, `pelis`, `recetario`, `checklist`, `menuActual`.
- **`render*()`** reconstruye el HTML completo de una sección. Se llama tras cada mutación de estado.

### Cache busting

Al modificar `app.js` o `app.css`, incrementar el parámetro `?v=N` en las referencias de `index.html`. Los navegadores móviles y el WebView cachean agresivamente.

### Audio en background

No llamar a `audio.play()` con la pantalla bloqueada desde JS — el navegador lo ignora silenciosamente. La solución es pre-reproducir a volumen `0.001` mientras la app está en primer plano y subir el volumen después. Las alarmas con pantalla bloqueada van siempre por notificación nativa.

### Ghost clicks en Android WebView

El evento `pointerdown` con `e.preventDefault()` no evita el `click` subsiguiente en Android WebView. Para botones que no deben disparar `click` en ciertos estados, usar un flag + `capture listener` en `document`.

### Modificaciones en node_modules

`TimedNotificationPublisher.java` está parcheado directamente en `node_modules` y commiteado con `git add -f`. Es la única forma viable sin crear un plugin propio. Si se actualiza `@capacitor/local-notifications`, replicar los cambios de `playAlarmOverridingSilent()` e `isAppInForeground()`.

### Roadmap planificado

- **Multiusuario:** Auth email/password + MySQL con PHP nativo en Plesk. 4 ficheros API, sesiones PHP. En diseño.
