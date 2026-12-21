# Contrato del servidor de televisión

Este documento describe mensajes y campos necesarios para interoperar con el servidor externo de NEO TV. Es una descripción de su interfaz, no una copia de su implementación. Su código y licencia están en <https://github.com/GONZALOcarreno99/neo-tv>.

El navegador utiliza el prefijo `/bridge`; Caddy lo elimina al reenviar a `IP-TV:8686`. No se publican endpoints adicionales del servidor.

## Vinculación y autorización

| Ruta del servidor | Parámetros | Respuesta |
|---|---|---|
| `/pair/start` | Ninguno | JSON; pide mostrar código en TV |
| `/pair` | `code`: seis cifras | JSON con `token` si la TV acepta |
| Resto de HTTP | `t`: token del teléfono | 403 si la TV revoca la autorización |
| `/ws` | `t`: token del teléfono | Actualización a WebSocket |

El protocolo compatible usa peticiones GET, incluso para cambios de estado. Por compatibilidad Luma conserva ese contrato, establece `no-store` y no reintenta cambios. Una futura API POST necesita coordinación con el servidor y no se simula como si ya existiera.

## Canal en vivo

La TV devuelve JSON con `awake`, `ime`, `adb`, y opcionalmente `wl`. El cliente envía `ping` para comprobar la conexión. Las teclas Android se envían como `k N`; la pulsación larga de aceptar como `l 23`. Se utilizan además:

| Mensaje | Finalidad |
|---|---|
| `power` | Cambiar estado de encendido |
| `app paquete.android` | Abrir aplicación |
| `t texto` | Introducir texto |
| `p dx dy instante` | Movimiento relativo del puntero |
| `c` / `cl` | Clic / clic sostenido |
| `h` | Ocultar puntero |

No hay cola persistente, reenvío de órdenes, Background Sync ni caché de mensajes.

## Funciones HTTP

- `/apps`: array de aplicaciones con `pkg` y `label`.
- `/opt?do=lista`: filas `paquete|grupo|recomendada|estado|descripción`.
- `/opt?do=estado`: filas `RAM|valor` y `LIBRE|valor`, entre otros campos del servidor.
- `/opt?do=aplicar&pkgs=...`: paquetes separados por comas o `ninguna`.
- `/opt?do=cache` y `/opt?do=revertir`: operaciones de mantenimiento.
- `/net` y `/net/scan`: JSON con `devices`, cuyos elementos incluyen `mac`, `ip`, `name`, `vendor`, `known` y `online`.
- `/net/name?mac=...&name=...`: asignar nombre.
- `/pc?do=state|on|off|sleep`: estado o petición al agente de PC ya configurado en el servidor.
- `/siri/new`: token separado para atajos.
- `/api?t=TOKEN-ATAJO&do=ACCIÓN`: enlace para Atajos. El cliente no lo ejecuta al crearlo.
- `/adbpair?code=...&port=...`: solicitar al servidor la autorización inalámbrica de la TV. El cliente no implementa ese protocolo nativo.

La autenticación definitiva y los permisos son responsabilidad del servidor. El cliente valida formatos, no intenta eludir permisos ni sustituye la autorización de la TV.
