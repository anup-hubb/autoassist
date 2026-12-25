import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import path from 'node:path';

const backend = fileURLToPath(new URL('../backend/', import.meta.url));
const frontend = fileURLToPath(new URL('../frontend/', import.meta.url));
const envPath = new URL('../backend/.env', import.meta.url);
const config = existsSync(envPath) ? parseEnv(readFileSync(envPath, 'utf8')) : {};
const port = process.env.PORT || config.PORT || '5001';
const require = createRequire(new URL('../frontend/package.json', import.meta.url));
const vite = path.join(path.dirname(require.resolve('vite/package.json')), 'bin/vite.js');
const children = [
  spawn(process.execPath, ['--watch', 'src/server.js'], {
    cwd: backend, stdio: 'inherit', env: { ...process.env, PORT: port }
  }),
  spawn(process.execPath, [vite], {
    cwd: frontend, stdio: 'inherit',
    env: { ...process.env, API_PROXY_TARGET: process.env.API_PROXY_TARGET || `http://127.0.0.1:${port}` }
  })
];

function stop(code = 0) {
  process.exitCode = code;
  children.forEach(child => child.kill());
}

children.forEach(child => {
  child.on('error', error => { console.error(error.message); stop(1); });
  child.on('exit', code => stop(code || process.exitCode));
});
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
