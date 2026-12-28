import type { Request, Response } from 'express';
import type { User } from '../middleware/auth.js';
import { AccountError, checkLogin, createToken, isLocalProfile, setPassword, toUser } from '../services/accountService.js';
import { logger } from '../utils/logger.js';

const MAX_FAILURES = 10;
const WAIT_MS = 5 * 60_000;
/** Wrong passwords by address and name, until the wait is over. */
const failures = new Map<string, { count: number; until: number }>();

const keyOf = (req: Request, username: string) => `${req.ip} ${username.toLowerCase().slice(0, 64)}`;

function isBlocked(key: string): boolean {
  const now = Date.now();
  for (const [k, f] of failures) if (f.until <= now) failures.delete(k);
  return (failures.get(key)?.count ?? 0) >= MAX_FAILURES;
}

/** Undefined when it isn't right; then the response is sent. The attempt counts before the check, so many at once don't get through. */
async function checkedAccount(req: Request, res: Response, username: string, password: string, refusal: { status: number; message: string }) {
  const key = keyOf(req, username);
  if (isBlocked(key)) {
    res.status(429).json({ message: 'Too many wrong passwords. Try again in five minutes' });
    return undefined;
  }
  failures.set(key, { count: (failures.get(key)?.count ?? 0) + 1, until: Date.now() + WAIT_MS });
  const account = await checkLogin(username, password);
  if (account) failures.delete(key);
  else {
    logger.info(`Wrong password from ${req.ip}`);
    res.status(refusal.status).json({ message: refusal.message });
  }
  return account;
}

function sendError(res: Response, error: unknown, what: string): void {
  if (error instanceof AccountError) {
    res.status(400).json({ message: error.message });
    return;
  }
  logger.error(`${what}: ${error instanceof Error ? error.message : error}`);
  res.status(500).json({ message: `${what}. The server's log says why` });
}

const NO_LOGIN = 'This app runs for one user, without a login';

export const login = async (req: Request, res: Response): Promise<void> => {
  const { username, password } = req.body ?? {};
  if (isLocalProfile()) {
    res.status(400).json({ message: NO_LOGIN });
    return;
  }
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    res.status(400).json({ message: 'Username and password are required' });
    return;
  }
  try {
    const account = await checkedAccount(req, res, username, password, { status: 401, message: 'Wrong username or password' });
    if (!account) return;
    res.json({ message: 'Authentication successful', token: createToken(account), user: toUser(account) });
  } catch (error) {
    sendError(res, error, "The login didn't work");
  }
};

export const getCurrentUser = (req: Request, res: Response): void => {
  res.json({ user: (req as Request & { user: User }).user });
};

/** Of the person's own account. Ends their other logins, so it gives a new token. */
export const changePassword = async (req: Request, res: Response): Promise<void> => {
  const { currentPassword, newPassword } = req.body ?? {};
  if (isLocalProfile()) {
    res.status(400).json({ message: NO_LOGIN });
    return;
  }
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    res.status(400).json({ message: 'The current and the new password are required' });
    return;
  }
  try {
    const { username } = (req as Request & { user: User }).user;
    if (!(await checkedAccount(req, res, username, currentPassword, { status: 400, message: "The current password isn't right" }))) return;
    res.json({ message: 'Password changed', token: createToken(await setPassword(username, newPassword)) });
  } catch (error) {
    sendError(res, error, "The password wasn't changed");
  }
};
