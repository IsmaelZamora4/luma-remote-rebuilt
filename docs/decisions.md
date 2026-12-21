# Decisiones y límites de esta implementación

## Alcance y autoría

Luma es un cliente web nuevo y un puente de despliegue. No se importan archivos ni historia Git del repositorio usado como referencia. No se incluyen los proyectos Android/iOS, el optimizador shell o el agente Windows externos. Por tanto, no se presenta este trabajo como autoría del servidor de televisión.

El historial inicial se crea en un directorio nuevo, con la identidad pública de GitHub del propietario y sin entradas `Co-authored-by`. Las referencias de compatibilidad en la documentación no son commits de contribuidores.

## Contrato de diseño

No se aportaron referencias visuales externas. Se eligió una interfaz propia: fondo de papel, verde sobrio, tipografía del sistema y un mando direccional cuadrado. Su tarea principal es enviar una orden con un toque. El estado de conexión permanece visible. El emparejamiento es una sección, no un modal que impida explorar la interfaz sin conexión.

En móvil se usa navegación inferior y una columna; en escritorio, navegación lateral y herramientas contiguas. Se comprueban 320, 768, 1024 y 1440 píxeles. Los controles emplean elementos nativos, etiquetas, foco visible y estados deshabilitados. No se bloquea el zoom.

## Responsabilidades

- `tv-client.js`: sesión, HTTP, conexión en vivo, caducidad y reconexión. Solo se reintenta establecer la conexión, nunca una orden.
- `main.js`: navegación, estados globales y operaciones básicas del mando.
- `library.js`: aplicaciones y mantenimiento, con exclusión mutua para operaciones de mantenimiento.
- `household.js`: red, PC y enlaces de Siri.
- `gestures.js`: movimiento temporal del puntero. Se descarta al perder la conexión o el foco.
- `install.js`, `worker.js` y `release.js`: instalación, versiones completas de caché y aceptación de actualizaciones.
- Caddy: HTTPS, enrutado permitido y aislamiento de archivos locales.

No se usa un framework ni un proceso de compilación de la interfaz. El navegador dispone de las APIs necesarias. Las dependencias npm son únicamente de pruebas.

## Mejoras respecto al cliente de referencia

HTTPS/WSS sin direcciones inseguras fijas; separación entre shell y puente; CSP sin scripts o estilos inline; nombres de dispositivos tratados como texto; validación del código; controles semánticos; estados offline; eliminación de texto pendiente al desconectar; confirmación de mantenimiento y apagado del PC; caché por lista permitida y actualizaciones explícitas.

## Lo que falta validar

Las pruebas usan Caddy real y un servidor simulado del protocolo. Aún falta probar una TV física y Safari en un iPhone físico. No se ha medido rendimiento del optimizador, que pertenece al servidor externo.

La configuración local necesita confianza manual en la autoridad de Caddy. Para prescindir de ella habría que elegir un dominio y proveedor DNS. Para prescindir del PC habría que desplegar un puente equivalente en otro equipo o crear un servidor de TV propio; no se afirma que ese servidor ya esté implementado aquí.

Los tokens del protocolo externo viajan en consultas. No compartas enlaces ni registros sin revisarlos. Los archivos privados de Caddy y los resultados de pruebas están excluidos de Git.
