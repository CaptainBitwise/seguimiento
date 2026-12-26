# Portal de seguimiento — Aguilar & Asociados

Sitio estático en HTML, CSS y JavaScript ES Modules. No requiere npm, compilación ni frameworks. Conecta al mismo Supabase que el dashboard. El acceso al portal es con **CUA y contraseña**: no pide ni envía correos, y el alta sigue requiriendo aprobación administrativa.

## Ejecutar en Windows

Desde `C:\Users\Captain\Desktop\Aguilar-asociaodos`:

```powershell
node .\aguilar-backend-supabase\scripts\serve-followup.mjs
```

- Portal: http://127.0.0.1:5501/portal/
- Dashboard: http://127.0.0.1:5501/dashboard/
- Detener: `Ctrl+C`.

Usar exactamente `127.0.0.1`: el dashboard histórico interpreta `localhost` como Supabase local. El servidor de desarrollo únicamente sirve las dos carpetas estáticas permitidas; no expone backend, backups ni plantillas. No abrir los HTML mediante `file://`: los módulos y Auth requieren HTTP/HTTPS.

## Operación

1. Crear cuenta con nombre, CUA, teléfono y contraseña de 12 caracteres como mínimo. El sistema deriva por su cuenta el identificador interno con el que Supabase conoce la cuenta (dominio `.invalid`, sin correo real) y no pide confirmación.
2. El perfil aparece pendiente en la gestión administrativa.
3. El administrador valida identidad, CUA y D.A.; aprueba en **Seguimiento de agentes → Gestión de agentes**.
4. Entrar con CUA y contraseña. El agente puede cambiarla en **Mi perfil → Cambiar contraseña**; si la olvida, el coordinador la restablece desde la consola de Supabase: no hay recuperación por correo. El administrador entra con su correo y contraseña, igual que en el dashboard.
5. Crear una solicitud con o sin OT. La corrección CIGNEE → CIGNNE necesita confirmación explícita.
6. Abrir una solicitud para conversar, consultar historial o preparar documentos de traspaso por descarga directa. No se archivan nuevas copias de PDF. Las referencias anteriores se conservan.

**Alta desde el dashboard.** El coordinador también puede crear la cuenta en **Seguimiento de agentes → Agentes → Dar de alta agente** con nombre, teléfono, correo de contacto y permiso. La CUA se asigna sola en secuencia desde `00445001` (o se respeta la que se indique), la contraseña temporal es `Asociado` + CUA y la cuenta sale activa de inmediato con el permiso elegido. El panel confirma CUA, permiso, estado y contraseña; el correo capturado queda solo como contacto, el acceso sigue siendo con CUA. Las cuentas creadas desde el dashboard son de **subagente**: ven Servicios de Caja y el Cotizador según el permiso, pero **sin Traspaso de cartera ni Generador H107**. Quien se registra solo en el portal conserva el acceso completo. El coordinador puede habilitar o quitar esos dos accesos después desde la ficha del agente.

Los estados GNP son capturas manuales con fuente y fecha. Los folios SEG son internos. La guía GMM no consulta ni modifica el portal privado de GNP.

Para el traspaso, el formulario admite de 1 a 8 pólizas con ramo y asegurado, un Tipo de movimiento (1 a petición del asegurado, 2 clave puente, 3 total) con su motivo filtrado, la ubicación y una firma opcional capturada en el recuadro o cargada como imagen. La firma se normaliza a un PNG de 720×240 como máximo 40000 caracteres de base64; si la imagen supera ese tamaño hay que dibujarla, o imprimir y firmar en papel. Los PDF se generan solo al descargarlos desde la Edge Function y el sitio no guarda versiones; la firma capturada sí se conserva con la solicitud para poder regenerarlos. La fila *Nombre y Firma D.A. que recibe* nunca se captura en línea: se descarga el PDF ya lleno y lo firma el coordinador de la D.A. en físico. No se recopilan INE. Confirmar la aceptación del formato aportado de 2021 con GNP/coordinador antes de presentar documentos reales. Datos demasiado largos para una casilla requieren corrección; no se recortan silenciosamente.

## Configuración y publicación

`js/config.js` contiene URL y clave **anon pública**, protegida por Auth y RLS. Nunca poner `service_role`, una clave secreta o un token CLI en el frontend. SDK Supabase 2.106.1 y pdf-lib 1.17.1 se sirven desde `js/vendor/` (ver su README): la CSP solo permite scripts del propio portal. Fuentes de Google; tipografía del sistema como alternativa.

Publicar exclusivamente el contenido de esta carpeta como raíz HTTPS de `seguimiento.aguilar-asociados.com`. No subir backend, paquete original, `.implementation`, archivos de entorno ni PDF de clientes. `.htaccess` incorpora cabeceras para Apache; replicarlas en otro servidor. El hosting reemplaza la cabecera CSP en los HTML, por eso `index.html` y las páginas sin conexión repiten la misma política en `<meta http-equiv>` (una prueba verifica que coincidan). No hacen falta reglas SPA: la entrada es `index.html`.

El sitio no se ha publicado al hosting por esta implementación. Ver [guía de despliegue](../aguilar-backend-supabase/FOLLOWUP_DEPLOYMENT.md) e [informe](../IMPLEMENTATION_REPORT.md).

## H107 — plantilla privada y datos temporales

El H107 se genera en el navegador desde la plantilla privada `h107-plantillas/h107-formato-original.pdf` en Supabase Storage. Solo los agentes aprobados con el acceso H107 habilitado obtienen un enlace temporal de 60 segundos. Se rellenan exclusivamente los campos indicados en `js/h107/fields.js`: datos del contratante, póliza, fecha, sexo, gobierno, motivos, beneficiarios cuando aplican, clave, zona y nombre del agente. Ninguna firma se agrega ni se archiva.

La plantilla física se entrega para carga en `aguilar-backend-supabase/plantillas/h107/`; ya no debe publicarse dentro de este sitio. Antes de publicar, aplicar la migración del bucket, subir el H107 y desplegar `followup-api`.

Los datos introducidos en el formulario existen solo temporalmente en memoria del navegador; al cerrar sesión se descartan. El agente debe guardar el PDF en su dispositivo si desea conservarlo.
