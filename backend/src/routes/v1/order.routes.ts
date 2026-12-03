import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { createOrder, listOrdersQuery, orderIdParam } from '../../validations/order.validation';
import * as orderController from '../../controllers/order.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.post('/', validate(createOrder), asyncHandler(orderController.create));
router.get('/', validate(listOrdersQuery, 'query'), asyncHandler(orderController.list));
router.get('/:id', validate(orderIdParam, 'params'), asyncHandler(orderController.detail));

export default router;
