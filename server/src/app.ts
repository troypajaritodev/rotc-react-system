import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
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

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      system: 'MinSU-ROTC OPMS',
      version: '1.0.0',
      time: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/campuses', campusesRouter);
  app.use('/api/users', usersRouter);
  app.use('/api', officesRouter);
  app.use('/api/periods', periodsRouter);
  app.use('/api/audit-logs', auditRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/tasks', tasksRouter);
  app.use('/api/approvals', approvalsRouter);
  app.use('/api/evaluations', evaluationsRouter);

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
