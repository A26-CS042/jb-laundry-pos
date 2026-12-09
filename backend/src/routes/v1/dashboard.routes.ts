import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { requireOwner } from '../../middlewares/auth.middleware';
import { dateRangeQuery, loadProjectionQuery, revenueTrendQuery } from '../../validations/dashboard.validation';
import * as dashboardController from '../../controllers/dashboard.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.use(requireOwner);

router.get('/summary', validate(dateRangeQuery, 'query'), asyncHandler(dashboardController.summary));
router.get('/revenue-trend', validate(revenueTrendQuery, 'query'), asyncHandler(dashboardController.revenueTrend));
router.get('/service-distribution', validate(dateRangeQuery, 'query'), asyncHandler(dashboardController.serviceDistribution));
router.get('/load-projection', validate(loadProjectionQuery, 'query'), asyncHandler(dashboardController.loadProjection));

export default router;
