import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { Prisma } from '@prisma/client';
import { authRouter } from './modules/auth/auth.routes.js';
import { campusesRouter } from './modules/campuses/campuses.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { officesRouter } from './modules/offices/offices.routes.js';
import { periodsRouter } from './modules/periods/periods.routes.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { attendanceRouter } from './modules/attendance/attendance.routes.js';
import { tasksRouter } from './modules/tasks/tasks.routes.js';
import { approvalsRouter } from './modules/approvals/approvals.routes.js';
import { evaluationsRouter } from './modules/evaluations/evaluations.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { clearanceRouter } from './modules/clearance/clearance.routes.js';
import { pipelineRouter } from './modules/pipeline/pipeline.routes.js';

/**
 * Express 4 ignores rejected promises in async handlers, so a failing request
 * never gets an answer (the browser just hangs) and the rejection can take the
 * whole process down. Wrap every layer of a router so errors reach `next`.
 */
function hardenRouter(router: express.Router) {
  type Layer = { handle: unknown; route?: { stack: Layer[] } };
  const stack = (router as unknown as { stack: Layer[] }).stack;

  const wrapHandle = (layer: Layer) => {
    const original = layer.handle as (...a: unknown[]) => unknown;
    if (typeof original !== 'function' || (original as { __hardened?: boolean }).__hardened) {
      return;
    }
    const wrapped = (req: unknown, res: unknown, next: (err?: unknown) => void) =>
      Promise.resolve(original(req, res, next)).catch(next);
    (wrapped as { __hardened?: boolean }).__hardened = true;
    // Preserve arity so Express still treats 4-arg handlers as error middleware.
    Object.defineProperty(wrapped, 'length', { value: original.length });
    layer.handle = wrapped;
  };

  for (const layer of stack) {
    if (layer.route) {
      for (const routeLayer of layer.route.stack) wrapHandle(routeLayer);
    } else {
      wrapHandle(layer);
    }
  }
}

export function createApp() {
  const app = express();

  app.use(helmet());
  const defaultLocalOrigins = [
    'http://localhost:5173',
    'http://localhost:5174',
    'http://localhost:5175',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5174',
    'http://127.0.0.1:5175',
  ];
  const envOrigins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowedOrigins = Array.from(new Set([...defaultLocalOrigins, ...envOrigins]));

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin)) {
          cb(null, true);
        } else {
          cb(new Error('Not allowed by CORS'));
        }
      },
      credentials: true,
    })
  );
  app.use(express.json());

  // Protect login & public OP link check-in from brute-force attempts (skipped in Vitest)
  if (!process.env.VITEST) {
    const authLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 25,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' },
    });
    app.use('/api/auth/login', authLimiter);
    app.use('/api/attendance/link-checkin', authLimiter);
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      system: 'MinSU-ROTC OPMS',
      version: '1.0.0',
      time: new Date().toISOString(),
    });
  });

  const routers: Array<[string, express.Router]> = [
    ['/api/auth', authRouter],
    ['/api/campuses', campusesRouter],
    ['/api/users', usersRouter],
    ['/api', officesRouter],
    ['/api/periods', periodsRouter],
    ['/api/audit-logs', auditRouter],
    ['/api/attendance', attendanceRouter],
    ['/api/tasks', tasksRouter],
    ['/api/approvals', approvalsRouter],
    ['/api/evaluations', evaluationsRouter],
    ['/api/notifications', notificationsRouter],
    ['/api/pipeline', pipelineRouter],
    ['/api/clearance', clearanceRouter],
  ];

  for (const [mountPath, router] of routers) {
    /*
     * Express 4 drops rejected promises from async handlers: the client gets no
     * response at all and waits until its own timeout. That is what made the app
     * look frozen ("Invalid manual attendance payload", "di makapag-login").
     *
     * This shim wraps every handler and middleware in the router so a rejection
     * is turned into `next(err)` and reaches the error middleware below. It is
     * applied here rather than in each route file so new routes are covered
     * automatically — you cannot forget it.
     */
    hardenRouter(router);
    app.use(mountPath, router);
  }

  /*
   * Unknown API path. Without this, Express falls through to its default HTML
   * error page, which the client cannot parse — it then shows a raw
   * "Request failed (404)" instead of something the user can act on.
   */
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'That API endpoint does not exist.' });
  });

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);

    /*
     * Map Prisma's known failures to real HTTP codes instead of a blanket 500.
     * The one that mattered in practice: P2025 ("record to update not found")
     * happened when an Instructor approved a duty log that had just been
     * cleared — the UI should say "refresh the list", not "internal error".
     */
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2025') {
        res.status(404).json({ error: 'That record no longer exists. Refresh the page and try again.' });
        return;
      }
      if (err.code === 'P2002') {
        res.status(409).json({ error: 'That value already exists (duplicate).' });
        return;
      }
      if (err.code === 'P2003') {
        res.status(409).json({ error: 'This record is still referenced by other data.' });
        return;
      }
    }

    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
