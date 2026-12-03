import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { dateRangeQuery } from '../../validations/dashboard.validation';
import * as reportController from '../../controllers/report.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.get('/cash', validate(dateRangeQuery, 'query'), asyncHandler(reportController.cash));

export default router;
