/**
 * Runs the commands of our own server for the pages. They don't import the start of the app, `bootstrap.ts`: another
 * application shows them without it, and there no page offers what needs a command.
 */
type Run = (name: string, ...args: unknown[]) => Promise<unknown>;

let runner: (() => Run | undefined) | undefined;

/** `find` is asked at each command, because the app starts after this. */
export function setCommandRunner(find: () => Run | undefined): void { runner = find; }

export function commandRunner(): Run {
  const run = runner?.();
  if (!run) throw new Error('A command was run before bootstrapApplication() was done.');
  return run;
}
