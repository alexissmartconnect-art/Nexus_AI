#!/usr/bin/env node
// Lance le serveur en mode développement (NODE_ENV=development, explicite : sans cela
// le serveur se comporte comme en production). Multiplateforme (Windows/macOS/Linux).
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tsxCli = join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const child = spawn(process.execPath, [tsxCli, 'server.ts', ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: process.env.NODE_ENV || 'development', NEXUS_ALLOW_LOCAL_MCP: process.env.NEXUS_ALLOW_LOCAL_MCP || '1' },
});
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
