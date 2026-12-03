import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { createOrder, listOrdersQuery, orderIdParam } from '../../validations/order.validation';
import * as orderController from '../../controllers/order.controller';
import * as receiptController from '../../controllers/receipt.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.post('/', validate(createOrder), asyncHandler(orderController.create));
router.get('/', validate(listOrdersQuery, 'query'), asyncHandler(orderController.list));
router.get('/:id', validate(orderIdParam, 'params'), asyncHandler(orderController.detail));

// Publik (dibuka pelanggan dari tautan nota).
router.get('/:id/receipt', validate(orderIdParam, 'params'), asyncHandler(receiptController.receipt));
// Untuk kasir: memuat nomor lengkap pelanggan, wajib dilindungi saat modul autentikasi tersedia.
router.get('/:id/whatsapp-link', validate(orderIdParam, 'params'), asyncHandler(receiptController.whatsappLink));

export default router;
