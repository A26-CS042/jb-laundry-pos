import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { requireCashier } from '../../middlewares/auth.middleware';
import { chatRateLimiter } from '../../middlewares/rateLimit.middleware';
import { createOrder, listOrdersQuery, orderIdParam, updateOrderStatus } from '../../validations/order.validation';
import * as orderController from '../../controllers/order.controller';
import * as receiptController from '../../controllers/receipt.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.post('/', requireCashier, validate(createOrder), asyncHandler(orderController.create));
router.get('/', requireCashier, validate(listOrdersQuery, 'query'), asyncHandler(orderController.list));
// Publik: pelacakan status cucian bebas PII memakai kode nota lengkap atau UUID.
// Wajib didaftarkan sebelum '/:id' agar segmen '/track/:code' tidak tertangkap parameter :id.
router.get('/track/:code', chatRateLimiter, asyncHandler(receiptController.trackOrder));
router.get('/:id', requireCashier, validate(orderIdParam, 'params'), asyncHandler(orderController.detail));
router.patch(
  '/:id/status',
  requireCashier,
  validate(orderIdParam, 'params'),
  validate(updateOrderStatus),
  asyncHandler(orderController.updateStatus)
);

// Publik (dibuka pelanggan dari tautan nota).
router.get('/:id/receipt', validate(orderIdParam, 'params'), asyncHandler(receiptController.receipt));
// Khusus kasir karena memuat nomor lengkap pelanggan.
router.get('/:id/whatsapp-link', requireCashier, validate(orderIdParam, 'params'), asyncHandler(receiptController.whatsappLink));

export default router;
