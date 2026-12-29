/** Gives a page the function that runs a command: `const run = useCommand()`, then `await run('<name>', input)`. */
import { runCommand } from './commands';

export const useCommand = (): typeof runCommand => runCommand;
