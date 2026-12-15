# PozApp

App Android para organizar la casa entre dos: menú de la semana, lista de la compra por supermercado, temporizadores, tareas, checklists, pelis pendientes, recetas, sitios para comer y una sección de datos personales cifrados. Es la que usamos en casa.

Empezó como PWA y la pasé a APK con Capacitor cuando necesité cosas que el navegador no deja hacer bien, sobre todo que una alarma suene con el móvil bloqueado y en silencio.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/capturas/oscuro.webp">
  <img src=".github/capturas/claro.webp" alt="Cuatro pantallas de PozApp: inicio con las secciones, menú semanal, lista de la compra con Alimerka, Mercadona y Lidl, y tareas con urgencia">
</picture>

<sub>Capturas con datos de ejemplo. La app sigue el tema claro u oscuro del sistema, y se puede cambiar a mano.</sub>

## Qué hace

| Sección | |
|---|---|
| Menú semanal | Comida y cena de cada día, por semana ISO, con el día de hoy marcado |
| Lista de la compra | Productos generales o de un súper concreto, y una vista por supermercado para ir tachando en la tienda |
| Temporizadores | Varios a la vez con nombre, Tabata, Pomodoro e intervalos a medida (ejercicio, descanso, rondas) |
| Tareas | Con fecha y urgencia |
| Checklist | Listas para camping, fin de semana y vacaciones |
| Pelis y series | Lo pendiente de ver, con plataforma y nota |
| Recetario | Ingredientes y preparación en acordeón |
| Restaurantes | Merenderos y restaurantes; se añaden compartiendo un sitio desde Google Maps |
| Datos | Fichas personales cifradas en el móvil con AES-256-GCM antes de subirlas |

## Cómo está hecha

```mermaid
flowchart LR
    subgraph Móvil["Android (Capacitor)"]
        W["WebView<br>HTML, CSS y JS sin frameworks"]
        N["Nativo<br>notificaciones, alarma,<br>compartir desde Maps"]
        W <--> N
    end
    W -- "HTTPS + X-App-Token" --> A["api.php"]
    A --> J[("Ficheros JSON")]
```

- **Interfaz**: HTML, CSS y JavaScript sin frameworks ni bundler, en `app/www`. Variables CSS para los dos temas.
- **Android**: Capacitor 8 con los plugins de notificaciones locales, barra de estado, orientación, splash y keep awake.
- **Backend**: un único `api.php` sin base de datos que guarda cada sección en un JSON. Acceso con token comprobado con `password_verify`, CORS limitado a los orígenes de la app y escritura con bloqueo de fichero.
- **Cifrado**: Web Crypto API, PBKDF2 con 600.000 iteraciones y AES-256-GCM. El servidor solo ve los datos cifrados.

Algunas cosas que costó resolver:

- **Alarma en silencio.** Parcheé el `TimedNotificationPublisher` del plugin de notificaciones para que, si el móvil está en silencio o vibración, ponga el volumen de alarma, haga sonar el aviso y deje todo como estaba al terminar.
- **Canales de notificación.** Android no deja cambiar el sonido de un canal ya creado. `MainActivity` borra el antiguo y crea uno nuevo con uso de alarma que se salta el No molestar.
- **Compartir desde Google Maps.** La app se registra como destino de `ACTION_SEND` y pasa el texto al WebView. Si la app estaba cerrada, reintenta hasta que el JavaScript está listo.
- **Sincronización.** La lista de la compra se actualiza sola cuando la cambia la otra persona, y solo repinta si hay cambios de verdad.

Lo tienes todo explicado en [documentacion.md](documentacion.md): endpoints, formato de los datos, permisos de Android y notas de desarrollo.

## Estructura

```
api.php              backend (todas las acciones)
config.example.php   plantilla para config.php con el hash del token
.htaccess            bloquea config.php y los JSON de datos
app/
  www/               la interfaz: index.html, js/app.js, css/app.css
  android/           proyecto Android generado por Capacitor
  node_modules/...   solo el plugin parcheado
NEWICONS/            iconos de las secciones a tamaño grande
```

## Ponerla en marcha

Servidor (PHP con Apache, sin base de datos):

```bash
cp config.example.php config.php
php -r "echo password_hash('tu-token', PASSWORD_BCRYPT);"   # pega el hash en config.php
```

Sube `api.php`, `config.php` y `.htaccess`. La primera vez que abras la app te pedirá el token.

App (JDK 21 y Android SDK):

```bash
cd app
npm install
git checkout -- node_modules   # npm pisa el plugin parcheado
npx cap sync android
./android/gradlew -p android assembleDebug
```

La URL de la API está al principio de `app/www/js/app.js`.
