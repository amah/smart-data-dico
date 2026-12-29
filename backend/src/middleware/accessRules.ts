/**
 * Who may call what, for everything that doesn't say so at its own route. It
 * runs before the routes and the ones of the framework, which have no login of
 * their own. In the `local` profile everybody may do everything.
 *
 * A new route needs a login even when nobody thought of it; the routes still name the roles they need with `authorizeJwt`.
 */
import type { NextFunction, Request, Response } from 'express';
import { UserRole } from './auth.js';
import { authorizeJwt } from './jwtAuth.js';

const { ADMIN, EDITOR, VIEWER } = UserRole;
const everybody = authorizeJwt([ADMIN, EDITOR, VIEWER]);
const editors = authorizeJwt([ADMIN, EDITOR]);
const admins = authorizeJwt([ADMIN]);

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

function ruleFor(method: string, rawPath: string): ReturnType<typeof authorizeJwt> | undefined {
  // Routes match any case, a closing slash and doubled ones, so this has to as well.
  const path = rawPath.toLowerCase().replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
  const isUnder = (...folders: string[]) => folders.some((f) => path === f || path.startsWith(`${f}/`));
  const isRead = READS.has(method);
  if (method === 'OPTIONS' || path === '/api/auth/login') return undefined;
  // How the server reaches the AI and other programs; a connection can start one.
  if (isUnder('/api/ai/config', '/api/ai/mcp', '/api/ai/test-tools')) return admins;
  // Where the project is stored and sent to.
  if (/^\/api\/git\/[^/]+\/(clone|init|remote)(\/|$)/.test(path)) return admins;
  if (isUnder('/fs', '/api/git')) return isRead ? everybody : editors;
  if (isUnder('/api/ai/prompts')) return isRead ? everybody : editors;
  if (isUnder('/api/ai')) return everybody;
  // Says whether a login is needed, to the app and to whoever watches the server.
  if (isRead && path === '/api/status') return undefined;
  if (!isRead && (path === '/api/entities' || path === '/api/dictionaries')) return editors;
  return isUnder('/api') ? everybody : undefined;
}

export function accessRules(req: Request, res: Response, next: NextFunction): void {
  const rule = ruleFor(req.method, req.path);
  if (rule) rule(req, res, next);
  else next();
}
