import { Router } from 'express';
import { requireCashier } from '../../middlewares/auth.middleware';
import validate from '../../middlewares/validate.middleware';
import asyncHandler from '../../utils/asyncHandler';
import * as chatInboxController from '../../controllers/chatInbox.controller';
import {
  adminReplySchema,
  adminSessionParamSchema,
  publicSessionParamSchema,
  updateChatThreadSchema,
  updateCustomerNameSchema,
} from '../../validations/chatInbox.validation';

export const chatInboxRouter: Router = Router();

chatInboxRouter.get('/', requireCashier, asyncHandler(chatInboxController.getInbox));
chatInboxRouter.post(
  '/:sessionId/reply',
  requireCashier,
  validate(adminSessionParamSchema, 'params'),
  validate(adminReplySchema),
  asyncHandler(chatInboxController.replyToThread)
);
chatInboxRouter.patch(
  '/:sessionId',
  requireCashier,
  validate(adminSessionParamSchema, 'params'),
  validate(updateChatThreadSchema),
  asyncHandler(chatInboxController.updateThread)
);

export const chatSessionPublicRouter: Router = Router();

chatSessionPublicRouter.get(
  '/:sessionId',
  validate(publicSessionParamSchema, 'params'),
  asyncHandler(chatInboxController.getPublicSession)
);
chatSessionPublicRouter.patch(
  '/:sessionId/read',
  validate(publicSessionParamSchema, 'params'),
  asyncHandler(chatInboxController.markPublicSessionRead)
);
chatSessionPublicRouter.patch(
  '/:sessionId/name',
  validate(publicSessionParamSchema, 'params'),
  validate(updateCustomerNameSchema),
  asyncHandler(chatInboxController.updatePublicSessionName)
);

export default chatInboxRouter;
