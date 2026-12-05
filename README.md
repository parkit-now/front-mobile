# front-mobile

Frontend mobile de Parkit (Expo + React Native).

## Google Maps

El mapa usa Google Maps en Android e iOS. Para validar tiles y credenciales de
forma representativa se debe usar un development build o build nativo con una
clave restringida por plataforma; la credencial incluida en Expo Go puede no
estar autorizada para todas sus versiones:

```bash
GOOGLE_MAPS_ANDROID_API_KEY="..."
GOOGLE_MAPS_IOS_API_KEY="..."
```

- Android: restringir por package `com.parkit.mobile` y certificado SHA-1.
- iOS: restringir por bundle identifier `com.parkit.mobile`.
- Restringir cada clave exclusivamente al Maps SDK de su plataforma.
- No versionar claves en `app.json` ni en el repositorio.

## Parkit Dev por USB (Android)

El mapa usa `react-native-maps` 1.26.0; Expo Go para SDK 52 incluye 1.18.0.
Por eso el proyecto completo requiere una compilacion propia. No bajar Maps
ni actualizar Expo para resolver `RNMapsAirModule`.

```bash
make dev-build-usb ENV_FILE=.env.production
make dev-usb ENV_FILE=.env.production
```

Tambien se admite `ENV_FILE=.env.local`. Con varios dispositivos, indicar
`DEVICE=<serial>` en ambos comandos. El entorno se carga directamente, sin
reemplazar `.env`. La primera compilacion puede demorar varios minutos; luego
alcanza `dev-usb` para cambios de JavaScript/TypeScript. Recompilar al cambiar
dependencias nativas o configuracion de la app.

- Instala **Parkit Dev** (`com.parkit.mobile.dev`, esquema `parkit-dev`), sin
  reemplazar Parkit ni compartir su sesion. Para este diagnostico usar email y
  contrasena: OAuth requiere autorizar su callback aparte, no se modifica prod.
- Requiere SDK Android completo en `ANDROID_HOME` (por defecto `~/Android/Sdk`)
  y Java 17 en `PARKIT_JAVA_HOME` (por defecto `/usr/lib/jvm/java-17-openjdk-amd64`).
  No cambia el Java predeterminado del equipo.
- La clave `GOOGLE_MAPS_ANDROID_DEV_API_KEY` va en `.env.android-dev.local`,
  ignorado por Git. Debe permitir solo Maps SDK for Android, paquete
  `com.parkit.mobile.dev` y SHA-1 del certificado `android/app/debug.keystore`.
  No reutilizar ni ampliar las restricciones de una clave release.
- `android/` es generado. Tanto `dev-build-usb` como `apk` regeneran Android
  limpiamente para no mezclar las identidades o claves de las variantes.
  No hacer cambios manuales alli; usar config plugins.
- Metro usa localhost:8081 con `adb reverse`. Detener otro Metro en ese puerto
  antes de iniciar. No hace falta Expo Go.
- Con `.env.production`, las acciones siguen siendo reales: limitar esta prueba
  a login, busquedas y lectura; no generar reservas ni pagos de prueba.

Los logs `[destination-search]` muestran proveedor, estado HTTP (o `null` si
no hubo respuesta), duracion, cantidad de resultados y resultado/timeout. No
registran consultas, coordenadas, tokens ni cuerpos de respuesta, y se desactivan
en release. Un proveedor caido produce **Busqueda incompleta** con reintento,
manteniendo los resultados recibidos de los demas.

Casos de comprobacion: `Obelisco`, `Facultad de Ingenieria UBA` y
`Paseo Colon e Independencia`. Al seleccionar una sugerencia, verificar el
destino y las cocheras Parkit dentro del radio actual de 5 km.

### Diagnostico del 4 de diciembre de 2026

- Build debug completado con Java 17, SDK 52 y Maps 1.26.0. Parkit Dev se
  instalo junto a Parkit 1.1.0 en el Samsung SM-S906E, sin reemplazarla.
  La app inicia y permite login sin el error `RNMapsAirModule`. La sesion y
  el destino reciente se conservaron despues de cerrar y reabrir Parkit Dev.
- En las busquedas de `Obelisco` y `Facultad de Ingenieria UBA` desde Android,
  inicialmente Photon respondio
  **403 Forbidden** (nginx); Georef y la busqueda de cocheras respondieron 200.
  El rechazo se resolvio identificando la app nativa con un `User-Agent`
  propio, su web publica y el repositorio como contacto tecnico, siguiendo
  las [indicaciones del mantenedor](https://community.openstreetmap.org/t/getting-403-response-when-calling-the-api-endpoint-via-a-specific-device/141345/5).
  No se suplanta un navegador ni se cambia el proveedor.
- Se verifico en pantalla el aviso de busqueda incompleta. Antes se ocultaba
  el fallo individual del proveedor y se presentaba como ausencia de resultados.
- `Paseo Colon e Independencia` devolvio una sugerencia de Georef pese al
  fallo de Photon. Al seleccionarla se renderizaron mapa, marcador de destino
  y dos cocheras; FIUBA aparecio a 83 m. El radio de consulta sigue siendo
  5000 m, cubierto por las pruebas del servicio y la pantalla de resultados.
- Las consultas publicas desde la PC si devolvieron Obelisco y FIUBA. Eso no
  demostraba que funcionaran desde Android. Despues del arreglo se verifico
  en el Samsung: Photon responde 200, Obelisco aparece primero y al elegirlo
  se muestra su marcador y dos cocheras cercanas. FIUBA tambien aparece como
  lugar, con direccion Avenida Paseo Colon 850.
- Se fijo `lang=default`: Photon no admite `lang=es` en esta instancia y una
  respuesta localizada en ingles podia ser descartada por el antiguo filtro de CABA.
  Es una correccion independiente de la identificacion del cliente.
- La busqueda ya no esta restringida a CABA: Georef consulta direcciones de
  Argentina y prioriza las coincidencias de CABA recibidas. Photon usa CABA
  como foco geografico, sin un rectangulo de exclusion. Las sugerencias
  incluyen localidad/provincia y no mezclan calles homonimas de otras ciudades.
  La cobertura de direcciones sigue dependiendo de los datos del proveedor.
- Las solicitudes Photon se separan al menos un segundo por instancia, se
  reutilizan consultas en curso y se omiten consultas intermedias pendientes.
  Cache en memoria de cinco minutos y hasta treinta consultas; los errores
  no se cachean. La web conserva el User-Agent que gestiona su navegador.
- Pruebas automatizadas: 450 casos aprobados, lint, typecheck y export web.
  Sin reservas, pagos, migraciones ni cambios de backend de produccion.

El servidor publico de Photon es de uso moderado y sin garantia de servicio;
ver su [politica de uso](https://github.com/komoot/photon#demo-server).
Antes de depender de el para produccion, evaluar una instancia propia o un
proveedor con condiciones de servicio acordes. El limite local no limita el
trafico agregado de varios dispositivos: si el uso total supera el permitido
por el servicio, hace falta una instancia propia o un proveedor contratado.

## Stack

- Expo SDK 52
- React Native
- Bun
- ESLint + Prettier
- Supabase JS
- Tipos de API generados desde OpenAPI

## Primera ejecución

```bash
cp .env.example .env
make install
make env-check
make sync-types
make dev
```

Nota: `make sync-types` requiere backend corriendo y `OPENAPI_URL` accesible (default `http://localhost:3000/api-json`).

## Estructura de carpetas

- `App.tsx`: entrypoint Expo.
- `src/lib/supabase/`: cliente y sesión.
- `src/generated/api-types.ts`: tipos API autogenerados.
- `src/test/`: tests unitarios.

## Contratos API automáticos ("DTOs" en front)

En este repo no usamos DTOs de Nest; usamos tipos OpenAPI generados.

```bash
make sync-types
```

Regla: no editar `src/generated/api-types.ts` a mano.

Si el backend usa otro puerto:

```bash
OPENAPI_URL=http://localhost:3001/api-json make sync-types
```

## Flujo para una feature nueva

1. Crear `src/features/<feature>/`.
2. Separar UI/hooks/services.
3. Tipar requests/responses con `src/generated/api-types.ts`.

## Expo con celular físico por cable (Android)

### Pre-requisitos en la PC

1. Tener `adb` instalado. En Ubuntu/Debian alcanza con:

   ```bash
   sudo apt install adb
   ```

   Eso deja el SDK en `/usr/lib/android-sdk`. `make install` y `make dev` autodetectan esa ruta (también `~/Android/Sdk`, `~/Android/sdk`, `/opt/android-sdk`) y exportan `ANDROID_HOME` para la sesión de Expo — no hace falta tocar tu shell. Si querés persistirlo igual:

   ```bash
   echo 'export ANDROID_HOME=/usr/lib/android-sdk' >> ~/.bashrc
   echo 'export PATH="$PATH:$ANDROID_HOME/platform-tools"' >> ~/.bashrc
   ```

2. `make install` te avisa con `Android SDK detectado en …` si la autodetección funcionó. Si dice `Android SDK no encontrado`, instalá `adb` o seteá `ANDROID_HOME` manualmente.

### Pre-requisitos en el celular (una sola vez)

1. **Settings → About phone → Software information** → tocar **Build number** 7 veces para habilitar **Developer options**.
2. **Settings → Developer options** → activar el switch principal (arriba) y después activar **USB debugging**. Va a aparecer un diálogo de advertencia → **OK**.
3. Conectar el cable USB. En el celular elegí cualquier modo USB que **no sea "Solo cargar"** (File transfer/MTP o PTP sirven).
4. En la pantalla del **celular** va a aparecer un popup **"Allow USB debugging from this computer?"** con una huella RSA → marcá **Always allow from this computer** → **Allow**.

   > Nota: ese popup aparece en el celular, no en la PC. Si te aparece en la PC un error de GVFS tipo `El objeto no existe en la ruta /org/gtk/vfs/mount/1`, ignoralo — es Nautilus intentando montar MTP, no tiene relación con adb.

### Verificación

```bash
adb devices
```

Debe listar tu serial con estado `device`. Si dice `unauthorized`, te perdiste el popup del paso 4; desenchufá, volvé a enchufar y mirá la pantalla del celular.

### Levantar la app

```bash
make dev
```

Vas a ver `→ ANDROID_HOME=… (autodetectado)` seguido del banner de Expo. Apretá **`a`** en la terminal y Expo va a instalar/abrir la app en el celular.

### Troubleshooting

- Si el cliente Expo no encuentra el bundler, levantá en localhost con port forwarding:

  ```bash
  bun run dev -- --localhost
  adb reverse tcp:8081 tcp:8081
  adb reverse tcp:19000 tcp:19000
  ```

- Si `localhost` falla, probar `bun run dev -- --tunnel`.
- Si usás backend local desde el teléfono sin reverse, usar la IP LAN de tu PC.

## Checklist antes de PR

```bash
make lint
make typecheck
make test
make build
```

## Comandos diarios

```bash
make help
make dev
make sync-types
make lint
make typecheck
make test
make build
```

## Git/PR

- PR siempre a `main`.
- `develop` se usa para validación integrada.
- Conventional Commits.

Ver [CONTRIBUTING.md](./CONTRIBUTING.md).
