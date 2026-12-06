#!/usr/bin/env node
/**
 * One-command dev launcher for MinSU-ROTC OPMS.
 *
 *   node scripts/dev.mjs              -> API + Student OP portal  (:4000 + :5173)
 *   node scripts/dev.mjs admin        -> API + Admin portal       (:4000 + :5174)
 *   node scripts/dev.mjs instructor   -> API + Instructor portal  (:4000 + :5175)
 *   node scripts/dev.mjs all          -> API + all three portals
 *
 * The API must be running before the portal can authenticate. Starting them
 * together is the whole point of this script: a dead API is the single most
 * common reason "login doesn't work".
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import net from 'node:net';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';

const PORTALS = {
  student: { port: 5173, label: 'student OP' },
  admin: { port: 5174, label: 'admin' },
  instructor: { port: 5175, label: 'instructor' },
};

const COLORS = {
  api: '\x1b[36m', // cyan
  student: '\x1b[32m', // green
  admin: '\x1b[35m', // magenta
  instructor: '\x1b[33m', // yellow
  system: '\x1b[90m', // grey
};
const RESET = '\x1b[0m';

const requested = (process.argv[2] ?? 'student').toLowerCase();
const targets = requested === 'all' ? Object.keys(PORTALS) : [requested];

if (targets.some((t) => !PORTALS[t])) {
  console.error(
    `Unknown portal "${requested}". Use one of: ${Object.keys(PORTALS).join(', ')}, all`,
  );
  process.exit(1);
}

function log(tag, message) {
  const color = COLORS[tag] ?? COLORS.system;
  console.log(`${color}[${tag}]${RESET} ${message}`);
}

/**
 * Is something already listening on this port?
 * Vite binds IPv6 loopback ([::1]) while Express binds 0.0.0.0, so a single
 * IPv4 probe would miss a running portal and start a duplicate. Check both.
 */
function isPortBusy(port) {
  const probe = (host) =>
    new Promise((resolve) => {
      const socket = net.connect({ port, host });
      const done = (busy) => {
        socket.destroy();
        resolve(busy);
      };
      socket.once('connect', () => done(true));
      socket.once('error', () => done(false));
      socket.setTimeout(600, () => done(false));
    });

  return Promise.all([probe('127.0.0.1'), probe('::1')]).then((results) => results.some(Boolean));
}

/** Does the API answer on :4000? (Any HTTP status means it is listening.) */
async function isApiHealthy() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const res = await fetch('http://127.0.0.1:4000/api/health', { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

const children = [];

function run(tag, cwd, npmScript) {
  const child = spawn('npm', ['run', npmScript], {
    cwd,
    shell: isWindows, // npm is a .cmd shim on Windows
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const pipe = (stream, isError) => {
    let buffer = '';
    stream.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const color = isError ? '\x1b[31m' : COLORS[tag] ?? COLORS.system;
        console.log(`${color}[${tag}]${RESET} ${line}`);
      }
    });
  };

  pipe(child.stdout, false);
  pipe(child.stderr, true);

  child.on('exit', (code) => {
    log(tag, `exited with code ${code ?? 'null'}`);
    // If one half dies the other is useless — shut the whole stack down.
    if (!shuttingDown) {
      log('system', 'stopping remaining processes...');
      shutdown(code ?? 1);
    }
  });

  children.push(child);
  return child;
}

let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (isWindows) {
      // Kill the whole tree; npm spawns node underneath itself.
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  }
  setTimeout(() => process.exit(code), 300);
}

process.on('SIGINT', () => {
  log('system', 'shutting down...');
  shutdown(0);
});
process.on('SIGTERM', () => shutdown(0));

async function main() {
  // Preflight: don't start a half-broken stack on occupied ports.
  const busy = [];
  if (await isPortBusy(4000)) busy.push('4000 (API)');
  for (const tag of targets) {
    if (await isPortBusy(PORTALS[tag].port)) busy.push(`${PORTALS[tag].port} (${tag})`);
  }

  if (busy.length) {
    // If it's already serving, that's not an error — it's the answer.
    const apiUp = await isApiHealthy();
    log('system', `port already in use: ${busy.join(', ')}`);
    if (apiUp) {
      log('system', 'the stack is ALREADY RUNNING — just open:');
      for (const tag of targets) {
        log(tag, `http://localhost:${PORTALS[tag].port}  (${PORTALS[tag].label})`);
      }
      log('system', 'to restart it, stop the running process first (Ctrl+C in its terminal).');
      process.exit(0);
    }
    log('system', 'close the process using that port, then run this again.');
    process.exit(1);
  }

  log('system', 'starting API and portal(s)...');
  run('api', join(root, 'server'), 'dev');
  for (const tag of targets) {
    run(tag, join(root, 'client'), `dev:${tag}`);
  }

  log('system', '---------------------------------------------');
  log('api', 'http://localhost:4000/api');
  for (const tag of targets) {
    log(tag, `http://localhost:${PORTALS[tag].port}  (${PORTALS[tag].label})`);
  }
  log('system', 'login: s1.admin@ / instructor@ / cadet.op@ minsu.edu.ph · Password123!');
  log('system', 'press Ctrl+C to stop everything');
  log('system', '---------------------------------------------');
}

main();
