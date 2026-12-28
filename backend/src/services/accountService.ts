/**
 * The people who may log in to a server (`team` and `server` profiles). They
 * are kept in the app's own folder, outside any project, with only a salted
 * hash of the password. The file is read each time, so an account removed or
 * changed with the `account` command counts at once, for open logins too.
 */
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { UserRole, type User } from '../middleware/auth.js';
import { loadAppFile, writeAppFile } from '../utils/appDir.js';

export interface Account extends User {
  /** `<salt>:<hash>`, both in hex. */
  password: string;
}

/** Something the person can correct; its message is shown to them. */
export class AccountError extends Error {}

const FILE = 'accounts.json';
export const MIN_PASSWORD = 12;
const MAX_PASSWORD = 256;
const MIN_SECRET = 32;

export const isLocalProfile = (): boolean => (process.env.PROFILE || 'local') === 'local';

/** Signs the logins. There is no default: whoever knows the secret can be anybody. */
export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET ?? '';
  if (secret.length < MIN_SECRET) {
    throw new AccountError(`${secret ? `JWT_SECRET is shorter than ${MIN_SECRET} characters` : "JWT_SECRET isn't set"}. The ${process.env.PROFILE} profile needs a long random one, for example from: openssl rand -hex 32`);
  }
  return secret;
}

export function listAccounts(): Account[] {
  const saved = loadAppFile<{ accounts?: Account[] }>(FILE);
  if (saved === undefined) return [];
  if (!Array.isArray(saved?.accounts)) throw new Error(`${FILE} has no list of accounts`);
  return saved.accounts;
}

const save = (accounts: Account[]) => writeAppFile(FILE, { accounts });
const byName = (accounts: Account[], username: string) => accounts.find((a) => a.username.toLowerCase() === username.toLowerCase());

const derive = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => scrypt(password.normalize('NFKC'), salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, key) => (e ? reject(e) : resolve(key))));

async function hash(password: string): Promise<string> {
  if (password.length < MIN_PASSWORD) throw new AccountError(`The password needs at least ${MIN_PASSWORD} characters`);
  if (password.length > MAX_PASSWORD) throw new AccountError(`The password can have at most ${MAX_PASSWORD} characters`);
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}

/** For a name nobody has, so that it takes as long to refuse as a wrong password. */
const NOBODY = `${'00'.repeat(16)}:${'00'.repeat(32)}`;

async function matches(password: string, stored: string): Promise<boolean> {
  if (password.length > MAX_PASSWORD) return false;
  const [salt, key] = stored.split(':').map((part) => Buffer.from(part, 'hex'));
  const given = await derive(password, salt);
  return key?.length === given.length && timingSafeEqual(given, key);
}

export async function checkLogin(username: string, password: string): Promise<Account | undefined> {
  const account = byName(listAccounts(), username);
  const isRight = await matches(password, account?.password ?? NOBODY);
  return isRight ? account : undefined;
}

export function roleOf(text: string): UserRole {
  const role = Object.values(UserRole).find((r) => r === text);
  if (!role) throw new AccountError(`The role must be ${Object.values(UserRole).join(', ')}`);
  return role;
}

export async function addAccount(username: string, role: UserRole, password: string): Promise<Account> {
  if (!/^[\p{L}\p{N}._@-]{1,64}$/u.test(username)) throw new AccountError('A user name has up to 64 letters, digits and . _ @ -');
  if (byName(listAccounts(), username)) throw new AccountError(`There is already an account ${username}`);
  const account = { id: randomUUID(), username, role, password: await hash(password) };
  save([...listAccounts(), account]);
  return account;
}

async function change(username: string, values: Partial<Account>): Promise<Account> {
  const accounts = listAccounts();
  const account = byName(accounts, username);
  if (!account) throw new AccountError(`There is no account ${username}`);
  const changed = { ...account, ...values };
  save(accounts.map((a) => (a === account ? changed : a)));
  return changed;
}

export const setPassword = async (username: string, password: string): Promise<Account> => change(username, { password: await hash(password) });
export const setRole = (username: string, role: UserRole): Promise<Account> => change(username, { role });

export function removeAccount(username: string): void {
  const accounts = listAccounts();
  const account = byName(accounts, username);
  if (!account) throw new AccountError(`There is no account ${username}`);
  save(accounts.filter((a) => a !== account));
}

/** Changes with the password, which ends the logins made with the earlier one. */
const versionOf = (account: Account) => createHash('sha256').update(account.password).digest('hex').slice(0, 16);

export const toUser = ({ id, username, role }: User): User => ({ id, username, role });

export function createToken(account: Account): string {
  const expiresIn = (process.env.TOKEN_EXPIRATION || '24h') as SignOptions['expiresIn'];
  return jwt.sign({ id: account.id, v: versionOf(account) }, jwtSecret(), { expiresIn, algorithm: 'HS256' });
}

/** The account a token stands for, as it is now. Throws when the token isn't valid, or not any more. */
export function userOfToken(token: string): User {
  const { id, v } = jwt.verify(token, jwtSecret(), { algorithms: ['HS256'] }) as { id?: string; v?: string };
  const account = listAccounts().find((a) => a.id === id);
  if (!account || versionOf(account) !== v) throw new jwt.JsonWebTokenError('the account was removed or its password changed');
  return toUser(account);
}

/**
 * Before a server starts: refuses to run without a secret, and makes the first
 * administrator from DICO_ADMIN_PASSWORD. Gives what the operator should know.
 */
export async function prepareAccounts(): Promise<string | undefined> {
  if (isLocalProfile()) return undefined;
  jwtSecret();
  if (listAccounts().length > 0) return undefined;
  const password = process.env.DICO_ADMIN_PASSWORD;
  if (!password) return 'Nobody can log in yet: there are no accounts. Add one with "smart-data-dico account add <name> --role admin", or set DICO_ADMIN_PASSWORD and start again';
  await addAccount('admin', UserRole.ADMIN, password).catch((e) => { throw e instanceof AccountError ? new AccountError(`DICO_ADMIN_PASSWORD: ${e.message}`) : e; });
  return 'Added the account admin with the password in DICO_ADMIN_PASSWORD. Later starts ignore this variable';
}
