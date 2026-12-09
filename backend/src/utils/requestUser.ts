import { Request } from 'express';
import AppError from './appError';

/**
 * ID pengguna login untuk audit trail (`created_by`, `recorded_by`, `requested_by`). Rute kasir & pemilik
 * selalu melewati `authenticate`; bila middleware itu terlepas, request ditolak alih-alih mencatat `null`.
 */
export const requireUser = (req: Request): NonNullable<Request['user']> => {
  if (!req.user) {
    throw new AppError(401, 'Autentikasi diperlukan. Silakan login terlebih dahulu.');
  }
  return req.user;
};

export const requireUserId = (req: Request): string => requireUser(req).id;

export default requireUserId;
