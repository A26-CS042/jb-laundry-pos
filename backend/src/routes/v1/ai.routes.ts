import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { parseWhatsAppChat } from '../../validations/order.validation';
import { predictChurnSchema } from '../../validations/ai.validation';
import * as aiController from '../../controllers/ai.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.post('/parse-whatsapp', validate(parseWhatsAppChat), asyncHandler(aiController.parseWhatsApp));
router.post('/predict-churn', validate(predictChurnSchema), asyncHandler(aiController.predictChurn));

export default router;
