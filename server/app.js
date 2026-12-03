// Builds the Express app with the JSON API under /api.
// index.js adds the React front end (Vite in dev, the built dist/ folder otherwise).
import express from 'express';
import session from 'express-session';
import { openDb } from './db.js';
import { HttpError, loadUser } from './lib.js';
import auth from './routes/auth.js';
import masters from './routes/masters.js';
import workload from './routes/workload.js';
import timetable from './routes/timetable.js';
import leave from './routes/leave.js';
import reports from './routes/reports.js';

export function createApp({ dbFile, reset = false } = {}) {
  const db = openDb(dbFile, { reset });
  const app = express();
  app.disable('x-powered-by');
  // behind Render's proxy: trust it so the session cookie can be marked secure (HTTPS only)
  const onHost = process.env.NODE_ENV === 'production';
  if (onHost) app.set('trust proxy', 1);
  app.use(express.json({ limit: '200kb' }));
  app.use(session({
    name: 'fwms.sid',
    secret: process.env.FWMS_SECRET || 'fwms-dev-secret-change-me',
    store: new session.MemoryStore(),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { httpOnly: true, sameSite: 'lax', secure: onHost, maxAge: 8 * 60 * 60 * 1000 },
  }));
  app.use((req, _res, next) => {
    req.db = db;
    next();
  });
  app.use(loadUser);

  const api = express.Router();
  api.use(auth, masters, workload, timetable, leave, reports);
  api.use((_req, _res, next) => next(new HttpError(404, 'No such page or record.')));
  // every error goes back as { error } with the right status code
  api.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad request.' });
    if (String(err?.message).includes('UNIQUE constraint failed')) return res.status(409).json({ error: 'That record already exists.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });
  app.use('/api', api);
  return { app, db };
}
