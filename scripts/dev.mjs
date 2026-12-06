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

    /*
     * Do NOT tear down the other services.
     *
     * The old behaviour was "if one half dies the other is useless — shut the
     * whole stack down". In practice that was actively harmful: leaving a
     * portal's terminal (Ctrl+C on a Vite window) killed the API too, so the
     * other two portals kept loading but every login failed with ECONNREFUSED.
     * From the user's side that reads as "hindi ako makapag-login" when in fact
     * the credentials were fine and only the API was gone.
     *
     * A dead service now announces itself and leaves the survivors running, so
     * the failure is visible and scoped. Ctrl+C still stops everything.
     */
    if (!shuttingDown) {
      const survivors = children.filter((c) => c !== child && c.exitCode === null).length;
      if (survivors > 0) {
        log('system', `"${tag}" stopped, but ${survivors} other service(s) are still running.`);
        log('system', 'restart it with: node scripts/dev.mjs ' + tag);
      } else {
        log('system', 'no services left running.');
      }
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
  /*
   * Start only what is missing.
   *
   * Earlier versions aborted the whole launch if ANY port was busy. That left
   * students with a dead API (:4000) and a missing portal (:5175) while two
   * portals still answered — the classic "I can't log in" report, caused by a
   * stale Vite process that outlived its terminal. Occupied is not failed:
   * a port that already serves only needs to be reported, not restarted.
   */
  const apiRunning = await isApiHealthy();
  const portalRunning = {};
  for (const tag of targets) {
    portalRunning[tag] = await isPortBusy(PORTALS[tag].port);
  }

  const toStart = [];
  if (!apiRunning) {
    if (await isPortBusy(4000)) {
      // Something else owns :4000 and it is not our API — starting would fail.
      log('system', 'port 4000 is taken by another program and the API is not answering.');
      log('system', 'stop that program, then run this again.');
      process.exit(1);
    }
    toStart.push('api');
  }
  for (const tag of targets) {
    if (!portalRunning[tag]) toStart.push(tag);
  }

  if (toStart.length === 0) {
    log('system', 'everything is ALREADY RUNNING — just open:');
    for (const tag of targets) {
      log(tag, `http://localhost:${PORTALS[tag].port}  (${PORTALS[tag].label})`);
    }
    log('system', 'to restart it, stop the running process first (Ctrl+C in its terminal).');
    process.exit(0);
  }

  const skipped = ['api', ...targets].filter((t) => !toStart.includes(t));
  if (skipped.length) {
    log('system', `already running, leaving alone: ${skipped.join(', ')}`);
  }

  log('system', 'starting API and portal(s)...');
  if (toStart.includes('api')) run('api', join(root, 'server'), 'dev');
  for (const tag of targets) {
    if (toStart.includes(tag)) run(tag, join(root, 'client'), `dev:${tag}`);
  }

  log('system', '---------------------------------------------');
  log('api', 'http://localhost:4000/api');
  for (const tag of targets) {
    log(tag, `http://localhost:${PORTALS[tag].port}  (${PORTALS[tag].label})`);
  }
  log('system', 'login: s1.admin@ / instructor@ / cadet.op@ minsu.edu.ph · Password123!');
  log('system', 'press Ctrl+C to stop everything');
  log('system', '---------------------------------------------');

  /*
   * Confirm the API actually came up. Starting a process is not the same as it
   * being ready: a bad import or a Prisma error exits immediately, and then
   * every portal loads but no login works. Say so loudly instead of letting the
   * user discover it.
   */
  if (toStart.includes('api')) {
    let up = false;
    for (let i = 0; i < 15 && !up; i++) {
      up = await isApiHealthy();
      if (!up) await new Promise((r) => setTimeout(r, 400));
    }
    if (up) {
      log('system', 'API is ready.');
    } else {
      log('system', 'WARNING: the API did not answer on :4000 — logins will fail.');
      log('system', 'read the [api] lines above for the real error.');
    }
  }
}

main();
