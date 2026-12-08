import { Request, Response } from 'express';
import * as authService from '../services/auth.service';
import { clearAuthCookie, setAuthCookie } from '../utils/authCookie';
import requireUserId from '../utils/requestUser';
import { success } from '../utils/response';

interface LoginBody {
  email: string;
  password: string;
  remember_me: boolean;
}

export const login = async (req: Request, res: Response): Promise<void> => {
  // Fail-fast sebelum query DB/bcrypt agar tidak muncul oracle 401/403 vs 500 saat JWT_SECRET kosong.
  authService.requireJwtSecret();

  const { email, password, remember_me } = req.body as LoginBody;
  const user = await authService.verifyCredentials(email, password);

  const ttlSeconds = remember_me ? authService.REMEMBER_ME_TTL_SECONDS : authService.SESSION_TTL_SECONDS;
  const { token, expiresAt } = authService.issueAccessToken(user, ttlSeconds);
  // Tanpa remember_me cookie hilang saat browser ditutup; token di dalamnya tetap kedaluwarsa 12 jam.
  setAuthCookie(res, token, remember_me ? ttlSeconds * 1000 : undefined);

  res.set('Cache-Control', 'no-store');
  success(res, {
    statusCode: 200,
    message: `Login berhasil. Selamat datang, ${user.name}.`,
    data: {
      user,
      // Untuk klien non-browser (header Bearer). Frontend web cukup memakai cookie HttpOnly
      // dan tidak menyimpan token ini di localStorage.
      access_token: token,
      token_type: 'Bearer',
      expires_at: expiresAt.toISOString(),
    },
  });
};

export const logout = async (_req: Request, res: Response): Promise<void> => {
  clearAuthCookie(res);
  res.set('Cache-Control', 'no-store');
  success(res, { statusCode: 200, message: 'Logout berhasil. Sesi di perangkat ini sudah diakhiri.' });
};

export const me = async (req: Request, res: Response): Promise<void> => {
  const user = await authService.getProfile(requireUserId(req));
  res.set('Cache-Control', 'no-store');
  success(res, { statusCode: 200, message: 'Profil pengguna berhasil dimuat.', data: user });
};
