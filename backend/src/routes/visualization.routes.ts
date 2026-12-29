import { Router } from 'express';
import { getGraphData, getImpactAnalysis, getLineage } from '../controllers/serviceController.js';
import { deleteSystem, getBehaviors, getClassifier, getDiagramModel, getPackageOverview, getStereotypeDefinitions, getSystemModel, patchClassifier, patchElement, postSystemElement } from '../controllers/umlController.js';
import { getChanges } from '../controllers/changesController.js';
import { diagramController } from '../controllers/diagramController.js';
import { UserRole } from '../middleware/auth.js';
import { authorizeJwt } from '../middleware/jwtAuth.js';
import { registerSystemAgentTools } from '../services/ai/systemTools.js';

registerSystemAgentTools(); // the AI chat's tools for the same elements

const router: Router = Router();
// Graph API for visualization
router.get('/api/graph/:service', getGraphData);
// What the diagrams draw, as UML
router.get('/api/uml/diagram', getDiagramModel);
router.get('/api/uml/packages', getPackageOverview);
router.get('/api/uml/behaviors', getBehaviors);
router.get('/api/uml/classifier', getClassifier);
router.patch('/api/uml/classifier/:id', authorizeJwt([UserRole.ADMIN, UserRole.EDITOR]), patchClassifier);
router.patch('/api/uml/element/:id', authorizeJwt([UserRole.ADMIN, UserRole.EDITOR]), patchElement);
router.get('/api/uml/stereotypes', getStereotypeDefinitions);
router.get('/api/uml/changes', getChanges);
router.get('/api/uml/system', getSystemModel);
router.post('/api/uml/system', authorizeJwt([UserRole.ADMIN, UserRole.EDITOR]), postSystemElement);
router.delete('/api/uml/system/:id', authorizeJwt([UserRole.ADMIN, UserRole.EDITOR]), deleteSystem);
// Impact analysis & lineage
router.get('/api/entities/:uuid/impact', getImpactAnalysis);
router.get('/api/entities/:uuid/lineage', getLineage);
// Diagram layout API
router.get('/api/diagrams', diagramController.listDiagramLayouts.bind(diagramController));
router.post('/api/diagrams', authorizeJwt([UserRole.ADMIN, UserRole.EDITOR]), diagramController.saveDiagramLayout.bind(diagramController));
router.get('/api/diagrams/:id', diagramController.loadDiagramLayout.bind(diagramController));
router.put('/api/diagrams/:id', authorizeJwt([UserRole.ADMIN, UserRole.EDITOR]), diagramController.updateDiagramLayout.bind(diagramController));
router.delete('/api/diagrams/:id', authorizeJwt([UserRole.ADMIN]), diagramController.deleteDiagramLayout.bind(diagramController));
export default router;
