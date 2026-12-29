/**
 * Centralized Configuration
 *
 * Single source of truth for backend configuration values.
 * Reads from environment variables with sensible defaults.
 */

import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

/**
 * Maximum number of agentic tool-call steps the AI chat loop may take in a
 * single turn (#192). A single hardcoded constant — no env var / runtime
 * config — shared by BOTH provider paths (the AI SDK `stepCountIs` cap and the
 * direct-client `maxSteps` loop) so the two can never drift. When the loop
 * exhausts this budget it ends with a graceful model "summary turn" rather than
 * a silent cut-off.
 */
export const AI_MAX_STEPS = 500;

/**
 * Mutable data directory — updated by /api/project/open (#95).
 *
 * Production deployments point at their own project dir (via `DATA_DIR`
 * env or the CLI `--data-dir` flag). Dev defaults to the repo's bundled
 * sample project (`samples/eshop/`), which is the only sample the repo
 * ships (#post-107).
 */
let _dataDir = process.env.DATA_DIR
  || (isProduction
    ? path.join(process.cwd(), 'data-dictionaries')
    : path.join(process.cwd(), '..', 'samples', 'eshop'));

const cacheTtl = process.env.PACKAGE_CACHE_TTL_MS ? Number(process.env.PACKAGE_CACHE_TTL_MS) : NaN;

export const config = {
  /** Server port */
  port: parseInt(process.env.PORT || '3001', 10),

  /** Base directory for data dictionaries (YAML files). Mutable at runtime (#95). */
  get dataDir(): string { return _dataDir; },
  set dataDir(v: string) { _dataDir = v; },

  /** How long a package that was read is kept, in milliseconds. */
  packageCacheTtl: Number.isFinite(cacheTtl) && cacheTtl >= 0 ? cacheTtl : 30_000,

  /** Deployment profile: local | team | server */
  profile: (process.env.PROFILE || 'local') as 'local' | 'team' | 'server',

  /** Environment */
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
};
