import { Router, type Request, type Response } from 'express';
import { UserRole } from '../middleware/auth.js';
import { authorizeJwt } from '../middleware/jwtAuth.js';
import { addFavorite, addRecent, BookmarkError, listBookmarks, removeFavorite, type Bookmarks, type BookmarkTarget } from '../services/bookmarkService.js';
import { logger } from '../utils/logger.js';

const router: Router = Router();
/** They are the user's own, so everybody who can read the model has them. */
const everybody = authorizeJwt([UserRole.ADMIN, UserRole.EDITOR, UserRole.VIEWER]);
const userOf = (req: Request): string => (req as Request & { user?: { id?: string } }).user?.id ?? 'local';

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 500;
const PAGE = /^\/(flat\/[a-z-]+|diagram(\/[^/?#]+)?)(\?[^#]*)?$/;

function isPage(address: string): boolean {
  try {
    decodeURIComponent(address);
    return PAGE.test(address);
  } catch {
    return false;
  }
}

function targetOf(body: Record<string, unknown> = {}): BookmarkTarget | undefined {
  const { kind, package: path, name, id, address } = body;
  if (kind === 'package' && isText(path)) return { kind, package: path };
  if (kind === 'class' && isText(path) && isText(name)) return { kind, package: path, name };
  if ((kind === 'state-machine' || kind === 'activity') && isText(id)) return { kind, id };
  if (kind === 'page' && isText(address) && isText(name) && isPage(address)) return { kind, address, name };
  return undefined;
}

async function answer(res: Response, work: () => Promise<Bookmarks>): Promise<void> {
  try {
    res.json({ data: await work() });
  } catch (e) {
    if (e instanceof BookmarkError) {
      res.status(e.status).json({ message: e.message });
      return;
    }
    logger.error(`Favorites failed: ${e}`);
    res.status(500).json({ message: 'The favorites could not be read or saved.' });
  }
}

const withTarget = (work: (user: string, target: BookmarkTarget) => Promise<Bookmarks>) => (req: Request, res: Response) => {
  const target = targetOf(req.body);
  if (!target) return res.status(400).json({ message: 'It must be a package, class, state machine, activity, table or diagram.' });
  return answer(res, () => work(userOf(req), target));
};

/**
 * @swagger
 * /api/bookmarks:
 *   get:
 *     summary: The user's favorites and recent items in this project
 *     description: Kept outside the project's files. A favorite that isn't in the model has `missing`.
 *     tags: [Bookmarks]
 */
router.get('/api/bookmarks', everybody, (req: Request, res: Response) => answer(res, () => listBookmarks(userOf(req))));

/**
 * @swagger
 * /api/bookmarks/favorites:
 *   post:
 *     summary: Add a favorite
 *     description: >
 *       Takes `kind` and what names the element: `package`; `package` and `name` for a class; `id` for a `state-machine` or
 *       `activity`; `address` and `name` for a `page`.
 *     tags: [Bookmarks]
 *   delete:
 *     summary: Remove the favorite with this `key`
 *     tags: [Bookmarks]
 */
router.post('/api/bookmarks/favorites', everybody, withTarget(addFavorite));
router.delete('/api/bookmarks/favorites', everybody, (req: Request, res: Response) => {
  const { key } = req.query;
  if (typeof key !== 'string' || !key) return res.status(400).json({ message: 'key is required' });
  return answer(res, () => removeFavorite(userOf(req), key));
});

/**
 * @swagger
 * /api/bookmarks/recent:
 *   post:
 *     summary: Remember that the user looked at an element
 *     tags: [Bookmarks]
 */
router.post('/api/bookmarks/recent', everybody, withTarget(addRecent));

export default router;
