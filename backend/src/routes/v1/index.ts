/**
 * Base Router API v1
 * Menangani routing dengan konvensi URL baku /api/v1/<resource>
 */

import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { apiRateLimiter, chatRateLimiter } from '../../middlewares/rateLimit.middleware';
import { websiteChatSchema } from '../../validations/ai.validation';
import * as aiController from '../../controllers/ai.controller';
import * as healthController from '../../controllers/health.controller';
import asyncHandler from '../../utils/asyncHandler';
import authRoutes from './auth.routes';
import aiRoutes from './ai.routes';
import serviceRoutes from './service.routes';
import settingRoutes from './setting.routes';
import orderRoutes from './order.routes';
import transactionRoutes from './transaction.routes';
import dashboardRoutes from './dashboard.routes';
import reportRoutes from './report.routes';
import customerRoutes from './customer.routes';
import pickupRoutes from './pickup.routes';
import { chatInboxRouter, chatSessionPublicRouter } from './chatInbox.routes';

export const router: Router = Router();

/**
 * GET /api/v1/health & GET /api/v1/health/ready
 * Endpoint liveness & readiness probe (dikecualikan dari rate limiter).
 */
router.get('/health', healthController.getLiveness);
router.get('/health/ready', asyncHandler(healthController.getReadiness));

// Health check dikecualikan dari rate limiter agar probe ketersediaan selalu merespons.
router.use(apiRateLimiter);

// Matriks akses: publik = /health, /health/ready, /services, /orders/:id/receipt, /chat, /chat/sessions/:sessionId,
// POST /pickups, /auth/login, /auth/logout;
// rute lain dilindungi per router lewat requireCashier (STAFF & OWNER) atau requireOwner.
router.use('/auth', authRoutes);
router.use('/ai', aiRoutes);
router.post('/chat', chatRateLimiter, validate(websiteChatSchema), asyncHandler(aiController.websiteChat));
router.use('/chat/sessions', chatSessionPublicRouter);
router.use('/chat-inbox', chatInboxRouter);
router.use('/pickups', pickupRoutes);
router.use('/services', serviceRoutes);
router.use('/settings', settingRoutes);
router.use('/orders', orderRoutes);
router.use('/transactions', transactionRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/reports', reportRoutes);
router.use('/customers', customerRoutes);

export default router;
