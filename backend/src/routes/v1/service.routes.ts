import { Router } from 'express';
import * as serviceController from '../../controllers/service.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.get('/', asyncHandler(serviceController.list));

export default router;
