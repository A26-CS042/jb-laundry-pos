import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { authenticate } from '../../middlewares/auth.middleware';
import { login } from '../../validations/auth.validation';
import * as authController from '../../controllers/auth.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.post('/login', validate(login), asyncHandler(authController.login));
// Publik agar cookie yang sudah kedaluwarsa tetap bisa dibersihkan.
router.post('/logout', asyncHandler(authController.logout));
router.get('/me', authenticate, asyncHandler(authController.me));

export default router;
