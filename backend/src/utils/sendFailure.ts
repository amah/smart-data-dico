import type { Response } from 'express';

/** Answers for an error. When storage refused a change, the reason is what the user needs. */
export function sendFailure(res: Response, what: string, error: unknown): Response {
  if ((error as { code?: string } | undefined)?.code === 'invalid-argument') {
    const reason = (error as Error).message;
    return res.status(400).json({ message: reason, errors: [reason] });
  }
  return res.status(500).json({ message: what, error });
}
