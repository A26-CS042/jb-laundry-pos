import { Router } from 'express';
import validate from '../../middlewares/validate.middleware';
import { authenticate, requireTrustedOriginIfCookiePresent } from '../../middlewares/auth.middleware';
import { loginRateLimiter } from '../../middlewares/rateLimit.middleware';
import { login } from '../../validations/auth.validation';
import * as authController from '../../controllers/auth.controller';
import asyncHandler from '../../utils/asyncHandler';

const router: Router = Router();

router.post('/login', loginRateLimiter, validate(login), asyncHandler(authController.login));
// Publik agar cookie yang sudah kedaluwarsa tetap bisa dibersihkan; tetap cek Origin jika cookie ikut terkirim.
router.post('/logout', requireTrustedOriginIfCookiePresent, asyncHandler(authController.logout));
router.get('/me', authenticate, asyncHandler(authController.me));

export default router;
