import express from 'express';
import { toNodeHandler, fromNodeHeaders } from 'better-auth/node';
import type { Auth } from './auth.js';
import { PortalSchema, RoleSchema } from '@resq/shared';
import cors from 'cors';
import helmet from 'helmet';
import { HealthSchema, ReadinessSchema } from '@resq/shared';
export interface Dependencies {
  checkDatabase: () => Promise<void>;
  checkIntelligence: () => Promise<void>;
}
export function createApp(
  deps: Dependencies,
  webOrigin = 'http://localhost:5173',
  auth?: Auth,
  workflow?: express.Router,
) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: webOrigin, credentials: true }));
  app.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  if (auth) {
    const allowedOrigins = new Set([webOrigin]);
    const localOrigin = new URL(webOrigin);
    if (['localhost', '127.0.0.1'].includes(localOrigin.hostname)) {
      localOrigin.hostname =
        localOrigin.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
      allowedOrigins.add(localOrigin.origin);
    }
    app.all('/api/auth/*splat', async (req, res) => {
      if (
        req.method !== 'GET' &&
        req.method !== 'HEAD' &&
        !allowedOrigins.has(req.get('Origin') ?? '')
      ) {
        res.status(403).json({
          error: 'invalid_origin',
          message: 'This request was not sent from a trusted RESQ Grid page.',
        });
        return;
      }
      const authPath = req.path.replace(/\/+$/, '');
      if (
        req.method === 'POST' &&
        /^\/api\/auth\/sign-(in|up)\//.test(authPath)
      ) {
        const current = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });
        if (authPath === '/api/auth/sign-in/anonymous' && current) {
          if (current.user.role !== 'CITIZEN') {
            res.status(403).json({
              message:
                'This browser is signed in to a staff workspace. Use a separate browser profile for citizen SOS.',
            });
          } else res.json({ user: current.user });
          return;
        }
        // An expired/revoked cookie must not clear the fresh cookie during
        // the anonymous plugin's post-sign-in account-link check.
        if (!current && req.headers.cookie) {
          const stale = new Set([
            'better-auth.session_token',
            '__Secure-better-auth.session_token',
            'better-auth.session_data',
            '__Secure-better-auth.session_data',
          ]);
          req.headers.cookie = req.headers.cookie
            .split(';')
            .filter((part) => !stale.has(part.split('=')[0].trim()))
            .join(';');
        }
      }
      // Never trust a client-supplied IP header for rate limiting.
      req.headers['x-resq-client-ip'] = req.socket.remoteAddress ?? 'local';
      return toNodeHandler(auth)(req, res);
    });
    app.get('/portals/:role', async (req, res) => {
      const role = RoleSchema.safeParse(req.params.role.toUpperCase());
      if (!role.success) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });
      if (!session) {
        res.status(401).json({ error: 'unauthorized' });
        return;
      }
      if (session.user.role !== role.data) {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      res.json(
        PortalSchema.parse({
          role: role.data,
          user: session.user,
          capabilities: ['account', 'session', 'portal'],
        }),
      );
    });
  }
  app.use('/reports/analyze', express.json({ limit: '64kb' }));
  app.use(express.json({ limit: '16kb' }));
  if (workflow) app.use(workflow);
  app.get('/health', (_req, res) => {
    res.json(HealthSchema.parse({ service: 'api', status: 'ok', phase: 0 }));
  });
  app.get('/ready', async (_req, res) => {
    const checks = await Promise.allSettled([
      deps.checkDatabase(),
      deps.checkIntelligence(),
    ]);
    const database = checks[0].status === 'fulfilled';
    const intelligence = checks[1].status === 'fulfilled';
    res.status(database && intelligence ? 200 : 503).json(
      ReadinessSchema.parse({
        status: database && intelligence ? 'ready' : 'not_ready',
        checks: { database, intelligence },
      }),
    );
  });
  app.use((_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });
  app.use(
    (
      error: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      void error;
      void _next;
      res.status(500).json({
        error: 'service_unavailable',
        message: 'Something went wrong. Please try again.',
      });
    },
  );
  return app;
}
