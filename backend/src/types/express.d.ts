// Diisi middleware `authenticate` (auth.middleware.ts) dengan peran terbaru dari database;
// undefined pada rute publik.
declare global {
  namespace Express {
    interface Request {
      user?: { id: string; role: 'OWNER' | 'STAFF' };
    }
  }
}

export {};
