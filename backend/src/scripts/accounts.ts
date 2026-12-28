/**
 * Manages who may log in to a server (`team` and `server` profiles). Run it as
 * the system user that runs the server: the accounts are in that user's
 * ~/.dico-app. The password is asked for, or read from the standard input, so
 * it never shows in the list of processes or the history of the shell.
 *
 * Usage: accounts add <name> --role admin|editor|viewer
 *        accounts password <name> | role <name> <role> | remove <name> | list
 *
 * Exit code: 0 when done, 1 when it couldn't be, 2 for a wrong command.
 */
/* eslint-disable no-console */
import readline from 'readline';
import { Writable } from 'stream';
import { AccountError, MIN_PASSWORD, addAccount, listAccounts, removeAccount, roleOf, setPassword, setRole } from '../services/accountService.js';

const USAGE = `Usage:
  account add <name> --role admin|editor|viewer
  account password <name>
  account role <name> admin|editor|viewer
  account remove <name>
  account list`;

function askHidden(question: string): Promise<string> {
  process.stderr.write(question);
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const rl = readline.createInterface({ input: process.stdin, output: silent, terminal: true });
  return new Promise((resolve, reject) => {
    rl.on('SIGINT', () => { rl.close(); process.stderr.write('\n'); reject(new AccountError('Stopped, nothing was changed')); });
    rl.question('', (answer) => { rl.close(); process.stderr.write('\n'); resolve(answer); });
  });
}

async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) {
    let text = '';
    for await (const chunk of process.stdin.setEncoding('utf8')) text += chunk;
    return text.replace(/\r?\n$/, '');
  }
  const password = await askHidden(`Password (at least ${MIN_PASSWORD} characters): `);
  if (password !== await askHidden('The same again: ')) throw new AccountError("The two passwords aren't the same");
  return password;
}

async function main([command, name, ...rest]: string[]): Promise<number> {
  if (command === 'list' && !name) {
    const accounts = listAccounts();
    console.log(accounts.map((a) => `${a.username}\t${a.role}`).join('\n') || 'No accounts');
    return 0;
  }
  if (command === 'add' && name && rest.length === 2 && rest[0] === '--role') {
    const role = roleOf(rest[1]);
    const account = await addAccount(name, role, await readPassword());
    console.log(`Added ${account.username} as ${account.role}`);
    return 0;
  }
  if (command === 'password' && name && rest.length === 0) {
    console.log(`Changed the password of ${(await setPassword(name, await readPassword())).username}. Open logins of this account have ended`);
    return 0;
  }
  if (command === 'role' && name && rest.length === 1) {
    const account = await setRole(name, roleOf(rest[0]));
    console.log(`${account.username} is now ${account.role}`);
    return 0;
  }
  if (command === 'remove' && name && rest.length === 0) {
    removeAccount(name);
    console.log(`Removed ${name}`);
    return 0;
  }
  console.error(USAGE);
  return 2;
}

main(process.argv.slice(2)).then(
  (code) => { process.exitCode = code; },
  (e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; },
);
