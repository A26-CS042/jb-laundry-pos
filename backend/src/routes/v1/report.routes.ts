import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { requireOwner } from '../../middlewares/auth.middleware';
import { dateRangeQuery } from '../../validations/dashboard.validation';
import * as reportController from '../../controllers/report.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.use(requireOwner);

router.get('/cash', validate(dateRangeQuery, 'query'), asyncHandler(reportController.cash));

export default router;
