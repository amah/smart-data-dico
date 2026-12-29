/** In the place of `backend/src/utils/logger.ts`: a package doesn't write to its user's console. */
const quiet = () => {};
export const logger = { error: quiet, warn: quiet, info: quiet, debug: quiet };
