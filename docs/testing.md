# Pruebas y alcance

## Comandos

Con Node.js 24 y las dependencias instaladas:

```powershell
npm ci --ignore-scripts
npm run prepare:release
npm run check
npm run test:unit
```

Las pruebas unitarias usan `node:test`, aserciones de la biblioteca estándar y relojes simulados. No necesitan red, Caddy ni una TV. Hay 23 casos que cubren sesiones, respuestas tardías, cancelación, expiración, errores, tiempos de espera, mensajes de estado y política de caché del service worker.

Para la integración:

```powershell
npx playwright install chromium
$env:CADDY_BIN = 'C:\Herramientas\caddy.exe'
npm run test:integration
```

También puedes ejecutar `npm test` para ambas suites. Caddy puede estar en PATH en lugar de definir `CADDY_BIN`.

Los 14 casos de navegador comprueban emparejamiento, órdenes, texto, aplicaciones, mantenimiento con confirmación y exclusión mutua, red, Siri, desconexión, revocación, puntero, aislamiento de archivos, actualizaciones de PWA y navegación a distintos anchos.

## Regresiones relevantes

- Una respuesta 403 de una petición vieja no borra una sesión nueva.
- Una respuesta de emparejamiento recibida después de desvincular no restaura el acceso.
- Las peticiones pendientes se cancelan al cambiar la identidad y se descartan cuerpos tardíos.
- Una conexión que no se completa deja de esperar; una orden fallida no se pone en cola.
- Los estados con tipos incorrectos no sustituyen el estado válido anterior.
- El mantenimiento fallido exige revisar otra vez antes de aplicar otra selección.
- Revisar o mantener la TV bloquea todos los controles de mantenimiento, incluso si llegan actualizaciones de estado en vivo.
- Las API, las consultas con tokens, las escrituras y los recursos externos quedan fuera de la caché.
- Una instalación incompleta no activa silenciosamente una nueva versión de la PWA.

## Otras comprobaciones

`npm run check` comprueba la sintaxis del cliente y que el identificador de la interfaz corresponde a los archivos actuales. `caddy validate --config server/Caddyfile --adapter caddyfile` valida la configuración del proxy. `npm audit` consulta vulnerabilidades conocidas de las dependencias.

CI ejecuta sintaxis y unitarias antes de instalar Chromium. Después valida Caddy y ejecuta la integración con su propia autoridad aislada.

## Lo que no demuestra esta suite

El servidor de TV está simulado y el navegador automatizado es Chromium. No se ha probado hardware real, las autorizaciones del fabricante, Safari en iPhone físico ni el rendimiento del optimizador externo. Los certificados de pruebas omiten validación solo en ese navegador aislado; el iPhone real sigue necesitando confiar en la autoridad de Caddy.
