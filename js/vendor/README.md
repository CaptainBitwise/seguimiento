# Librerías servidas por el portal

La CSP solo permite scripts de `'self'`: ninguna librería se carga desde un CDN.
Cada archivo sale de su paquete oficial de npm; para actualizar, regenera el
archivo con un nombre de versión nuevo, actualiza las importaciones y la huella
de esta tabla (la verifica `js/vendor/vendor.test.mjs`).

| Archivo | Origen | SHA-256 |
| --- | --- | --- |
| `supabase-js-2.106.1.js` | `@supabase/supabase-js@2.106.1`, bundle ESM con `esbuild@0.25 --bundle --format=esm --minify --platform=browser --target=es2020` de `export {createClient} from '@supabase/supabase-js'` | `e8e0a9921fa6ea82626f11c92b0d90bde6a3d017d70a1516a8b17b07cd134b39` |
| `pdf-lib-1.17.1.esm.min.js` | `pdf-lib@1.17.1`, `dist/pdf-lib.esm.min.js` sin la línea `sourceMappingURL` | `a4eb247afbb2d445e4b0e2ed1e4bee9dd8c7f3a26f5965b9e11afb615d4c53f5` |

Licencias: `supabase-js-LICENSE` (MIT) y `pdf-lib-LICENSE.md` (MIT).
