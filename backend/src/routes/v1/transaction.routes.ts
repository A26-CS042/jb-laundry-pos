import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { requireCashier } from '../../middlewares/auth.middleware';
import { createTransaction, listTransactionsQuery } from '../../validations/transaction.validation';
import * as transactionController from '../../controllers/transaction.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.get('/', requireCashier, validate(listTransactionsQuery, 'query'), asyncHandler(transactionController.list));
router.post('/', requireCashier, validate(createTransaction), asyncHandler(transactionController.create));

export default router;
