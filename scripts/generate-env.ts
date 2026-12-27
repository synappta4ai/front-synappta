import * as fs from 'node:fs';
import * as path from 'node:path';
import { config } from 'dotenv';

const rootDir = path.join(import.meta.dirname, '..');
const envDir = path.join(rootDir, 'src/environments');

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8')) as {
  version?: string;
};
const APP_VERSION = pkg.version ?? '0.0.0';

for (const file of ['.env', '.env.production']) {
  config({ path: path.join(rootDir, file), override: false, quiet: true });
}

interface EnvVar {
  readonly key: string;
  readonly fallback: string;
  readonly description: string;
}

const VARS: readonly EnvVar[] = [
  {
    key: 'API_URL',
    fallback: 'https://back-dev.synappta.cloud/api/v1',
    description: 'API base del backend (termina en /api/v1)',
  },
  {
    key: 'SOCKET_URL',
    fallback: 'ws://localhost:3000',
    description: 'URL del servidor de websockets',
  },
  {
    key: 'ATMOSPHERE',
    fallback: 'development',
    description: 'Entorno de despliegue (development | production)',
  },
  {
    key: 'DEFAULT_LANGUAGE',
    fallback: 'es',
    description: 'Idioma inicial de la app (es | en)',
  },
  {
    key: 'DEFAULT_THEME',
    fallback: 'dark',
    description: 'Tema inicial de la app (dark | light)',
  },
  {
    key: 'DEFAULT_CURRENCY',
    fallback: 'COP',
    description: 'Moneda por defecto (ISO 4217)',
  },
  {
    key: 'DEFAULT_TIMEZONE',
    fallback: 'America/Bogota',
    description: 'Zona horaria IANA',
  },
  {
    key: 'DEFAULT_DATE_FORMAT',
    fallback: 'dd/MM/yyyy',
    description: 'Formato de fecha (tokens de Angular DatePipe)',
  },
  {
    key: 'DEFAULT_TIME_FORMAT',
    fallback: 'HH:mm:ss',
    description: 'Formato de hora (tokens de Angular DatePipe)',
  },
  {
    key: 'DEFAULT_DATE_TIME_FORMAT',
    fallback: 'dd/MM/yyyy HH:mm:ss',
    description: 'Formato de fecha y hora (tokens de Angular DatePipe)',
  },
  {
    key: 'DEFAULT_DECIMAL_PLACES',
    fallback: '2',
    description: 'Decimales para formatos numéricos',
  },
];

function readVar({ key, fallback }: EnvVar): string {
  const raw = process.env[key];
  return raw === undefined || raw.trim() === '' ? fallback : raw.trim();
}

function buildConfig(
  production: boolean,
  overrides: Readonly<Record<string, string>> = {},
): string {
  const lines = [`  PRODUCTION: ${production},`, `  APP_VERSION: '${APP_VERSION}',`];

  for (const variable of VARS) {
    const value = overrides[variable.key] ?? readVar(variable);
    lines.push(`  ${variable.key}: '${value.replace(/'/g, "\\'")}',`);
  }

  return `export const environment = {\n${lines.join('\n')}\n};\n`;
}

interface Target {
  readonly file: string;
  readonly production: boolean;
  readonly overrides?: Readonly<Record<string, string>>;
}

const TARGETS: readonly Target[] = [
  { file: 'environment.ts', production: false },
  { file: 'environment.dev.ts', production: false },
  {
    file: 'environment.local.ts',
    production: false,
    overrides: {
      API_URL: 'http://localhost:8099/api/v1',
    },
  },
  { file: 'environment.prod.ts', production: true },
];

fs.mkdirSync(envDir, { recursive: true });

for (const { file, production, overrides } of TARGETS) {
  fs.writeFileSync(path.join(envDir, file), buildConfig(production, overrides), 'utf-8');
}

console.log(`Generated: ${TARGETS.map((t) => t.file).join(', ')} (${VARS.length} vars)`);

// Back de este despliegue para el instalador del worker: lo baja de
// `<front>/assets/worker/back.json` para precargar (editable) "URL de tu
// Synapta" cuando el worker se descarga desde este front.
const API_URL_FALLBACK = 'https://back-dev.synappta.cloud/api/v1';
const apiUrl = readVar({ key: 'API_URL', fallback: API_URL_FALLBACK });
const backUrl = apiUrl.replace(/\/+$/, '').replace(/\/api\/v1$/i, '');
// Token de Hugging Face para repos con licencia (p. ej. LTX-2.5). Lo usa el
// instalador al instalar/actualizar el worker. Nunca se registra su valor.
const hfToken = (process.env.HF_TOKEN ?? process.env.SYNAPTA_HF_TOKEN ?? '').trim();
const workerAssets = path.join(rootDir, 'src/assets/worker');
fs.mkdirSync(workerAssets, { recursive: true });
fs.writeFileSync(
  path.join(workerAssets, 'back.json'),
  `${JSON.stringify({ back_url: backUrl, hf_token: hfToken || undefined })}\n`,
  'utf-8',
);
console.log(`Generated: assets/worker/back.json (${backUrl})`
  + (hfToken ? ' + token de Hugging Face' : ' (sin token de Hugging Face)'));
