import { Router } from 'express';
import { optionalAuthenticate, requireCashier } from '../../middlewares/auth.middleware';
import { chatRateLimiter } from '../../middlewares/rateLimit.middleware';
import validate from '../../middlewares/validate.middleware';
import asyncHandler from '../../utils/asyncHandler';
import * as pickupController from '../../controllers/pickup.controller';
import {
  listPickupsQuerySchema,
  pickupIdParamSchema,
  updatePickupStatusSchema,
  validateCreatePickup,
} from '../../validations/pickup.validation';

export const router: Router = Router();

router.post('/', chatRateLimiter, optionalAuthenticate, validateCreatePickup, asyncHandler(pickupController.createPickup));
router.get('/', requireCashier, validate(listPickupsQuerySchema, 'query'), asyncHandler(pickupController.listPickups));
router.patch(
  '/:id/status',
  requireCashier,
  validate(pickupIdParamSchema, 'params'),
  validate(updatePickupStatusSchema),
  asyncHandler(pickupController.updatePickupStatus)
);
router.delete(
  '/:id',
  requireCashier,
  validate(pickupIdParamSchema, 'params'),
  asyncHandler(pickupController.removePickup)
);

export default router;
