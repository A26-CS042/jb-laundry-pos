import { Request, Response, NextFunction, RequestHandler } from 'express';

// Express 4 tidak meneruskan rejection dari handler async ke error middleware.
export const asyncHandler =
  (handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    handler(req, res, next).catch(next);
  };

export default asyncHandler;
