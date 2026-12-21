# Luma Remote

Un mando web local para Android TV, diseñado para usar desde el iPhone. **Cliente nuevo, interfaz propia e historial independiente.**

Luma se conecta a un servidor de TV compatible con el protocolo de NEO TV. El servidor de la televisión es una dependencia externa: este repositorio no contiene su código, APK, launcher, optimizador nativo ni prototipo iOS.

![Vista móvil de Luma Remote](docs/preview.png)

## Funciones

- Mando con navegación, volumen, reproducción, encendido y teclado.
- Puntero táctil con toque, desplazamiento y pulsación sostenida.
- Lista de aplicaciones y apertura desde el móvil.
- Consulta y mantenimiento de la TV con confirmación antes de hacer cambios.
- Dispositivos de la red y nombres personalizados.
- Control del PC cuando esté configurado en el servidor de la TV.
- Enlaces HTTPS para crear atajos de Siri.
- PWA con interfaz guardada sin conexión y actualizaciones que esperan aceptación.
- Caddy como puente HTTPS/WSS. No requiere App Store ni suscripciones.

Las funciones dependen de las capacidades y autorizaciones del servidor instalado en la TV. No se ha comprobado todavía en un iPhone físico ni con una televisión real.

## Arquitectura

```text
Safari / PWA → HTTPS y WSS → PC con Caddy → HTTP y WS local → servidor de TV
```

El PC debe permanecer encendido. Sin conexión puedes abrir la interfaz guardada; no puedes controlar una televisión inaccesible. Las órdenes nunca se almacenan para ejecutarse más tarde. Los tokens y respuestas del servidor no entran en la caché del service worker.

## Empezar

Necesitas una TV con el servidor compatible configurado, Caddy 2 en Windows e IP privadas estables para el PC y la TV.

```powershell
.\tools\Start.ps1 -TvAddress 192.168.1.50 -ListenAddress 192.168.1.20
```

Sustituye esas IP por las de tu red. Abre `https://192.168.1.20:8443` en Safari, completa la confianza del certificado y vincula usando el código de la TV. Después, **Compartir → Añadir a pantalla de inicio**.

**La confianza del certificado necesita un paso manual en iOS.** Lee [la guía de instalación](docs/iphone.md). El script no cambia el firewall, los certificados de Windows, el router ni el arranque automático.

## Desarrollo y pruebas

El cliente usa módulos JavaScript y APIs del navegador, sin framework ni dependencias en producción. Caddy 2.11.9 sirve los archivos incluidos. Node.js 24 solo es necesario para desarrollo y pruebas.

```powershell
npm ci
npx playwright install chromium
npm run prepare:release
npm run check
$env:CADDY_BIN = 'C:\Herramientas\caddy.exe' # si no está en PATH
npm test
```

`npm test` ejecuta primero las pruebas unitarias de `node:test` y después las de integración con navegador y Caddy. Puedes ejecutarlas por separado con `npm run test:unit` y `npm run test:integration`. Las unitarias no requieren Caddy ni descargar un navegador. CI comprueba las unitarias antes de instalar las dependencias del navegador.

Tras editar `web/`, ejecuta `npm run prepare:release` y guarda `web/release.js`. La versión se calcula por contenido, normalizando los finales de línea entre Windows y Linux. El worker precarga una versión completa y espera aceptación para reemplazarla.

Las pruebas usan Caddy real y un servidor simulado. La validación de su CA aislada se omite **solo dentro del navegador de pruebas**; en el iPhone se debe confiar en la CA real.

## Organización

| Directorio | Responsabilidad |
|---|---|
| `web/` | Interfaz, adaptador del protocolo, gestos y PWA |
| `server/` | Puente local Caddy |
| `tools/` | Arranque Windows y generación de la versión |
| `tests/` | Simulador y pruebas del comportamiento observable |
| `docs/` | Instalación, protocolo y decisiones |

## Origen y compatibilidad

Este cliente se ha escrito de nuevo: no se importan archivos ni commits del repositorio anterior. Se han consultado las operaciones del protocolo de [NEO TV](https://github.com/GONZALOcarreno99/neo-tv) para interoperar con su servidor. Ese proyecto sigue teniendo su propia autoría y licencia. Luma no se presenta como una reescritura del servidor de TV ni como un producto oficial de NEO.

Consulta [el contrato de compatibilidad](docs/protocol.md), [las decisiones de implementación](docs/decisions.md) y [las fuentes técnicas](docs/references.md).

La [revisión y plan de mejora](docs/improvement-plan.md) y la [guía de pruebas](docs/testing.md) describen los fallos corregidos y el alcance de la verificación.

## Licencia

Código de Luma Remote: [MIT](LICENSE), © IsmaelZamora4. Las dependencias y servicios externos conservan sus respectivas licencias. La historia Git solo contiene los commits de esta implementación.
