import { Router } from 'express';
import { AUTH_COOKIE } from '../../config/env';
import * as serviceController from '../../controllers/service.controller';
import { extractAccessToken, requireOwner } from '../../middlewares/auth.middleware';
import validate from '../../middlewares/validate.middleware';
import { findActiveUser, verifyAccessToken } from '../../services/auth.service';
import AppError from '../../utils/appError';
import asyncHandler from '../../utils/asyncHandler';
import { listServicesQuery, serviceIdParam, updateService } from '../../validations/service.validation';

const router: Router = Router();

const requireOwnerForInactiveQuery = asyncHandler(async (req, _res, next) => {
  const wantsInactive = String(req.query.include_inactive ?? '').toLowerCase() === 'true';
  if (!wantsInactive) {
    next();
    return;
  }

  const extracted = extractAccessToken(req.cookies?.[AUTH_COOKIE.name], req.get('authorization'));
  if (!extracted) {
    throw new AppError(403, 'Akses ditolak. Parameter include_inactive hanya tersedia untuk akun OWNER.');
  }

  const payload = verifyAccessToken(extracted.token);
  const user = await findActiveUser(payload.sub);
  if (!user) {
    throw new AppError(401, 'Pengguna tidak ditemukan atau tidak aktif.');
  }

  if (user.role !== 'OWNER') {
    throw new AppError(403, 'Anda tidak memiliki izin untuk mengakses daftar layanan nonaktif.');
  }

  req.user = { id: user.id, role: user.role };
  next();
});

router.get('/', requireOwnerForInactiveQuery, validate(listServicesQuery, 'query'), asyncHandler(serviceController.list));
router.patch(
  '/:id',
  ...requireOwner,
  validate(serviceIdParam, 'params'),
  validate(updateService),
  asyncHandler(serviceController.update)
);

export default router;
