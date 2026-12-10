import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { requireCashier, requireOwner } from '../../middlewares/auth.middleware';
import { churnRiskListQuery, customerPhoneParam, listCustomersQuery } from '../../validations/customer.validation';
import * as customerController from '../../controllers/customer.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.get('/', requireCashier, validate(listCustomersQuery, 'query'), asyncHandler(customerController.list));
// Daftar prioritas retensi memanggil model untuk banyak pelanggan sekaligus, jadi khusus dasbor pemilik.
router.get('/churn-risk', requireOwner, validate(churnRiskListQuery, 'query'), asyncHandler(customerController.churnRiskList));
router.get(
  '/:phone/churn-risk',
  requireCashier,
  validate(customerPhoneParam, 'params'),
  asyncHandler(customerController.churnRisk)
);

export default router;
