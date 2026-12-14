import { Router } from 'express';
import * as settingController from '../../controllers/setting.controller';
import { requireCashier, requireOwner } from '../../middlewares/auth.middleware';
import validate from '../../middlewares/validate.middleware';
import asyncHandler from '../../utils/asyncHandler';
import { updateSettings } from '../../validations/setting.validation';

const router: Router = Router();

router.get('/', ...requireCashier, asyncHandler(settingController.get));
router.patch('/', ...requireOwner, validate(updateSettings), asyncHandler(settingController.update));

export default router;
