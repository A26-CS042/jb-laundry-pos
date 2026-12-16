import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { requireCashier, requireOwner } from '../../middlewares/auth.middleware';
import { parseWhatsAppChat } from '../../validations/order.validation';
import { draftMessageSchema, predictChurnSchema } from '../../validations/ai.validation';
import * as aiController from '../../controllers/ai.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.post('/parse-whatsapp', requireCashier, validate(parseWhatsAppChat), asyncHandler(aiController.parseWhatsApp));
router.post('/predict-churn', requireOwner, validate(predictChurnSchema), asyncHandler(aiController.predictChurn));
router.post('/draft-message', requireCashier, validate(draftMessageSchema), asyncHandler(aiController.draftMessage));

export default router;
