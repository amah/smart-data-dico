import { Router } from 'express';
import { putAppliedProfiles, putProfile, readEffectiveShapes, readEffectiveStyles, readMetamodel, removeProfile } from '../../controllers/metamodelController.js';
import { UserRole } from '../../middleware/auth.js';
import { authorizeJwt } from '../../middleware/jwtAuth.js';

const router: Router = Router();
const WRITE = authorizeJwt([UserRole.ADMIN, UserRole.EDITOR]);
// UML core + profiles
router.get('/api/metamodel', readMetamodel);
router.get('/api/metamodel/element-styles', readEffectiveStyles);
router.get('/api/metamodel/shapes', readEffectiveShapes);
router.put('/api/metamodel/applied', WRITE, putAppliedProfiles);
router.put('/api/metamodel/profiles/:name', WRITE, putProfile);
router.delete('/api/metamodel/profiles/:name', authorizeJwt([UserRole.ADMIN]), removeProfile);
export default router;
