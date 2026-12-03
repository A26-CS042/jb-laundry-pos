import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { createTransaction } from '../../validations/transaction.validation';
import * as transactionController from '../../controllers/transaction.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.post('/', validate(createTransaction), asyncHandler(transactionController.create));

export default router;
