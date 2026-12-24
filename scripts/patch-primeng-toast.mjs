/**
 * Parche de compatibilidad PrimeNG 21 + Angular 22.
 *
 * `primeng-toast` calcula el estilo del host como
 *
 *   right:  (pos === 'top-right' || pos === 'bottom-right') && '20px',
 *   bottom: (pos === 'bottom-left' || …) && '20px',
 *
 * Cuando la condición es falsa la expresión devuelve `false`, y Angular 22
 * lo reporta en cada render con NG0318 («`[style.bottom]` was bound to an
 * invalid value … received `boolean`»). El toast se posiciona bien, pero el
 * aviso ensucia la consola y Sentry en cada carga.
 *
 * PrimeNG 22.1.6 lo corrigió usando ternarios con `null`. Este script aplica
 * ese mismo cambio sobre la 21.x sin saltar de major.
 *
 * Idempotente: si el patrón ya no está (dependencia actualizada), no hace nada.
 * Se ejecuta en `postinstall`.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const FILE = 'node_modules/primeng/fesm2022/primeng-toast.mjs';

const RULES = [
  [
    "right: (_position === 'top-right' || _position === 'bottom-right') && '20px',",
    "right: _position === 'top-right' || _position === 'bottom-right' ? '20px' : null,",
  ],
  [
    "bottom: (_position === 'bottom-left' || _position === 'bottom-right' || _position === 'bottom-center') && '20px',",
    "bottom: _position === 'bottom-left' || _position === 'bottom-right' || _position === 'bottom-center' ? '20px' : null,",
  ],
];

if (!existsSync(FILE)) {
  console.warn('[patch-primeng-toast] primeng no instalado, nada que parchear.');
  process.exit(0);
}

const source = await readFile(FILE, 'utf8');
let patched = source;
let applied = 0;

for (const [from, to] of RULES) {
  if (patched.includes(from)) {
    patched = patched.replace(from, to);
    applied++;
  }
}

if (applied === 0) {
  if (patched.includes('? \'20px\' : null')) {
    console.log('[patch-primeng-toast] ya parcheado.');
  } else {
    console.log('[patch-primeng-toast] patrón no encontrado (¿PrimeNG actualizado?). Sin cambios.');
  }
  process.exit(0);
}

await writeFile(FILE, patched, 'utf8');
console.log(`[patch-primeng-toast] ${applied} regla(s) aplicadas para silenciar NG0318.`);
