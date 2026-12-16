# Generador H107

Módulos del formato oficial H107. Todo lo que vive aquí es **puro y sin DOM**:
`fields.js`, `pdf.js`, `payment.js` y `config.js` se importan igual desde el
navegador que desde `node --test`, por lo que cualquier agente puede leerlos,
probarlos o reutilizarlos sin levantar la página.

## La tabla de columnas es la única fuente de verdad

`fields.js` describe cada casilla del formato:

```js
poliza: {
  name: 'Text87',      // nombre real del campo AcroForm de la plantilla
  page: 1, type: 'Tx', // Tx = texto, Btn = casilla de verificación
  w: 79.1, h: 29.2,    // caja en puntos PDF
  fontSize: 12, minFontSize: 9,
  maxChars: 11,        // aquí empieza el aviso (se reduce la letra)
  hardMaxChars: 15,    // aquí se rechaza el texto: nunca se trunca
  meaning: 'Número de póliza',  // texto que ve el agente en el error
}
```

Las columnas repetidas (beneficiarios 1-3) son arreglos de tres con la misma
forma. De esa tabla se derivan:

| Export | Uso |
| --- | --- |
| `H107_FIELDS` | validación, escritura y presupuestos |
| `MOTIVO_LINEAS` | los dos renglones reales de «Otros cambios» |
| `MOTIVO_MAX_CHARS` | aviso temprano del motivo |
| `WRITABLE_FIELDS` | lista cerrada de campos escribibles |
| `SIGNATURE_FIELDS` | firmas: nunca se tocan |

Antes de añadir o mover una casilla, actualiza `fields.js`: `pdf.js` no
contiene coordenadas ni topes propios.

## Reglas de texto

- `normalizarWinAnsi(texto)` compone las tildes capturadas como combinación,
  convierte guiones tipográficos en `-`, espacios no separables en espacio
  simple y elimina los caracteres invisibles.
- Lo que sobrevive a esa normalización y no cabe en WinAnsi (emoji, otras
  letras) se **rechaza nombrando el carácter y su punto de código**
  (`«😀» (U+1F600)`): el agente sabe exactamente qué corregir.
- Ningún texto se recorta. Si no cabe en la caja, falla la validación.

## Descarga

`view.js` entrega el PDF generado por `navigator.share({files})` cuando el
dispositivo lo permite (iOS/Android) y usa `<a download>` como respaldo, con
`window.open` para el navegador que ignora el atributo. Cancelar la hoja de
compartir no es un error. El H107, el formato de cobro y la carta de
cancelación comparten ese mismo camino (`entregar()`).

## Ruta de cancelación

Elegir **Cancelar póliza** agrega una segunda entrega: `carta-cancelacion.js`
genera, desde cero y sin plantilla privada, la carta que el cliente firma
(reproduce `CANCELACION.docx` con póliza, nombre y fecha del wizard).

| Pieza | Papel |
| --- | --- |
| `CARTA_LUGAR_DEFECTO`, `CARTA_MOTIVO_DEFECTO` (`config.js`) | valores iniciales del formulario |
| `textoCarta(data)` | la carta como párrafos planos, en el orden del `.docx` |
| `validarCarta(data)` | todos los problemas de una vez, antes de tocar pdf-lib |
| `envolver(texto, measure, ancho)` | ajuste por palabras, sin truncar |
| `buildCarta({data})` | el PDF (Letter, Helvetica WinAnsi) |
| `cartaFileName(poliza)` | `CARTA-CANCELACION-<póliza>.pdf` |

En esta ruta el H107 **no** pasa por firma digital: se descargan los dos
documentos y quien firma es el cliente, sobre la carta. La validación de la
carta vive en su propio módulo; `validateH107` solo aprendió el identificador
`cancelacion` en su lista de movimientos.

## Pruebas

```powershell
node --test js/h107/*.test.mjs
```

- `fields.test.mjs` — invariantes de la tabla de columnas (recorre todas las
  columnas, no una por una).
- `pdf.test.mjs` — validación, normalización de caracteres, topes y motivo.
- `view.test.mjs` — camino de descarga y conexión con el shell (`sw.js`).
- `carta-cancelacion.test.mjs` — texto de la carta, validación previa a
  pdf-lib, envoltura de párrafos y la ruta en el catálogo.
