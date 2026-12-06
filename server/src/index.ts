import 'dotenv/config';
import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 4000);
const app = createApp();

/*
 * Last line of defence.
 *
 * Express 4 does NOT forward rejected promises from async handlers to the error
 * middleware. One `await prisma.dutyLog.update()` on a deleted row (P2025) was
 * enough to crash the entire process, and from that moment every portal showed
 * "cannot reach the API" instead of a login error. A single bad request must
 * never take the whole system down for everyone.
 *
 * Unknown rejections are logged loudly but the server keeps serving.
 */
let crashing = false;
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection] request failed but the API keeps running:', reason);
  crashing = false;
});

process.on('uncaughtException', (err) => {
  // Genuine programming errors (bad module state) still deserve a restart, but
  // log first so the cause is never lost. Use a short delay so in-flight
  // responses can finish before the process exits.
  console.error('[uncaughtException] API will restart:', err);
  if (crashing) return;
  crashing = true;
  setTimeout(() => process.exit(1), 200);
});

const server = app.listen(port, () => {
  console.log(`MinSU-ROTC OPMS API listening on http://localhost:${port}`);
});

// Keep-alive tuning: without this, an idle proxy connection can be reused just
// as the server closes it, surfacing as a spurious ECONNRESET in the portals.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
