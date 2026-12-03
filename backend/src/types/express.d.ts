// Diisi oleh middleware autentikasi (belum tersedia); sampai saat itu selalu undefined.
declare global {
  namespace Express {
    interface Request {
      user?: { id: string; role: 'OWNER' | 'STAFF' };
    }
  }
}

export {};
