# Instalación en una red doméstica

## Antes de arrancar

La TV debe tener un servidor compatible funcionando en el puerto 8686. La configuración de su depuración y permisos se hace en la TV; Luma no instala ni autoriza aplicaciones por ti. El iPhone y el PC deben poder comunicarse con ella. Las redes de invitados pueden impedirlo.

Instala [Caddy](https://caddyserver.com/docs/install) en el PC. No hace falta Node.js para usar la PWA. Reserva direcciones privadas estables para el PC y la TV desde tu router.

## Arranque

Desde la carpeta del proyecto:

```powershell
.\tools\Start.ps1 -TvAddress 192.168.1.50 -ListenAddress 192.168.1.20 -Caddy 'C:\Herramientas\caddy.exe'
```

Usa tus direcciones, no las del ejemplo. Por defecto sirve HTTPS en 8443, enlazado solo a la dirección indicada. El proceso permanece en la consola y se detiene con Ctrl+C.

Si Windows bloquea la conexión entrante, configura manualmente una regla para TCP 8443, limitada al perfil privado y a tu subred doméstica. No abras puertos del router hacia Internet. El script no modifica el firewall.

## Confianza de la autoridad local

Esta configuración usa `tls internal` de Caddy. Es gratis y no exige un dominio, pero el iPhone necesita confiar en su autoridad de certificados.

1. Arranca Caddy una vez. El certificado público se genera en `.runtime/authority/pki/authorities/local/root.crt`.
2. Transfiere **solo ese archivo público** a tu iPhone por un canal que controles y ábrelo para instalar su perfil. Si utilizas iCloud Drive, el certificado público se subirá a tu cuenta; Luma no hace ninguna transferencia automática.
3. Instala el perfil desde Ajustes y activa su confianza completa en **General → Información → Ajustes de confianza de los certificados**. La redacción puede variar según iOS.
4. Abre la dirección HTTPS del PC en Safari. Debe cargar sin advertencias.

Una autoridad raíz permite confiar en los certificados que emite. Instala únicamente la de tu propia instancia. Protege `.runtime/`, que contiene sus claves. **No envíes archivos `.key` ni compartas la carpeta completa.** Esta carpeta está fuera de Git y del servidor de archivos.

La [guía de Apple](https://support.apple.com/en-us/102390) explica la confianza manual. Si dejas de usar Luma, puedes retirar el perfil del iPhone.

Para evitar instalar una raíz se puede usar un dominio con certificado público y validación DNS. No está configurado aquí: requiere elegir dominio/proveedor y configurar sus credenciales. No exige exponer el mando a Internet.

## Vincular y guardar

Abre `https://IP-DEL-PC:8443`, pulsa **Mostrar código en la TV** y escribe las seis cifras. Luma conserva el token del servidor solo en el almacenamiento local de ese origen.

En Ajustes de Luma debe aparecer **Interfaz guardada en este dispositivo**. En Safari elige **Compartir → Añadir a pantalla de inicio**. Un origen distinto, una IP nueva o un almacenamiento separado pueden requerir otro emparejamiento.

Al recibir una interfaz nueva, Ajustes muestra **Instalar nueva interfaz**. Actívala al terminar cualquier operación: la página se recargará. No se actualiza ningún APK.

## Límites prácticos

- El PC, Caddy y el servidor de TV deben funcionar para enviar órdenes.
- Sin red, solo se abre la interfaz previamente guardada. iOS puede eliminar sus datos por espacio o por decisión del usuario.
- El tramo PC–TV mantiene HTTP/WS del servidor externo. Usa una LAN de confianza.
- Apagar el mismo PC que ejecuta Caddy interrumpe también el mando y los atajos.
- No compartas las URLs de Siri: incluyen autorización para una acción.
- Desvincular en Luma borra sus credenciales locales. Para revocar acceso en el servidor, utiliza su opción de olvidar dispositivos.

| Síntoma | Qué comprobar |
|---|---|
| HTTPS no abre | IP del PC, proceso Caddy y acceso por firewall privado |
| Error de certificado | Perfil correcto, confianza completa y misma IP de arranque |
| Interfaz visible, TV sin conexión | Servidor de TV abierto, puerto 8686 e IP correcta |
| Código rechazado | Solicita uno nuevo y revisa la pantalla de la TV |
| Orden tardó demasiado | Revisa el estado real antes de repetirla; no se reintenta automáticamente |
