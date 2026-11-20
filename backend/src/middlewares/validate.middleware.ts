/**
 * Joi Validation Middleware
 */

import { Request, Response, NextFunction } from 'express';
import { ObjectSchema } from 'joi';
import { error } from '../utils/response';

export const validate = (schema: ObjectSchema, property: 'body' | 'query' | 'params' = 'body') => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const { error: validationError, value } = schema.validate(req[property], {
      abortEarly: false,
      stripUnknown: true,
    });

    if (validationError) {
      const formattedErrors = validationError.details.map((detail) => ({
        field: detail.path.join('.'),
        message: detail.message.replace(/['"]/g, ''),
      }));

      error(res, {
        statusCode: 400,
        message: 'Validasi input tidak sesuai ketentuan',
        errors: formattedErrors,
      });
      return;
    }

    req[property] = value;
    next();
  };
};

export default validate;
