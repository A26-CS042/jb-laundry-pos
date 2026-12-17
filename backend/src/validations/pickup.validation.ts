import { RequestHandler } from 'express';
import Joi from 'joi';
import { PickupBagType, PickupLocationType, PickupRequestSource, PickupRequestStatus } from '@prisma/client';
import { error as sendError } from '../utils/response';

const LOCATION_TYPES = Object.values(PickupLocationType);
const BAG_TYPES = Object.values(PickupBagType);
const PICKUP_STATUSES = Object.values(PickupRequestStatus);
const PICKUP_SOURCES = Object.values(PickupRequestSource);

const PHONE_REGEX = /^(?:\+62|62|0)[0-9]{8,15}$/;

const checklistEntrySchema = Joi.object({
  id: Joi.string().trim().min(1).max(60).required(),
  label: Joi.string().trim().min(1).max(100).required(),
  quantity: Joi.number().integer().min(0).max(500).required(),
});

const detectedSatuanSchema = Joi.object({
  itemId: Joi.string().trim().min(1).max(60).required(),
  name: Joi.string().trim().min(1).max(100).required(),
  price: Joi.number().integer().min(0).max(100_000_000).required(),
  quantity: Joi.number().integer().min(1).max(500).required(),
});

const aiTagSchema = Joi.object({
  label: Joi.string().trim().min(1).max(120).required(),
  variant: Joi.string().valid('info', 'warning', 'danger').required(),
  kind: Joi.string().valid('location', 'warning', 'urgent', 'satuan').required(),
});

export const createPickupSchema = Joi.object({
  customer_name: Joi.string().trim().min(2).max(100).required().messages({
    'string.empty': 'Nama pelanggan wajib diisi.',
    'string.min': 'Nama pelanggan minimal 2 karakter.',
    'string.max': 'Nama pelanggan maksimal 100 karakter.',
    'any.required': 'Nama pelanggan wajib diisi.',
  }),
  customer_phone: Joi.when('$allowEmptyPhone', {
    is: true,
    then: Joi.string()
      .trim()
      .allow(null, '')
      .default('')
      .custom((raw: string | null, helpers) => {
        const cleaned = (raw || '').replace(/[\s\-().]/g, '');
        if (!cleaned) return '';
        if (!PHONE_REGEX.test(cleaned)) {
          return helpers.message({
            custom: 'Nomor WhatsApp tidak valid. Gunakan awalan 08 atau +628 (10-15 digit).',
          });
        }
        return cleaned;
      }),
    otherwise: Joi.string()
      .trim()
      .required()
      .custom((raw: string, helpers) => {
        const cleaned = (raw || '').replace(/[\s\-().]/g, '');
        if (!PHONE_REGEX.test(cleaned)) {
          return helpers.message({
            custom: 'Nomor WhatsApp tidak valid. Gunakan awalan 08 atau +628 (10-15 digit).',
          });
        }
        return cleaned;
      })
      .messages({
        'string.empty': 'Nomor WhatsApp pelanggan wajib diisi untuk konfirmasi dan nota digital.',
        'any.required': 'Nomor WhatsApp pelanggan wajib diisi untuk konfirmasi dan nota digital.',
      }),
  }),
  location_type: Joi.string()
    .valid(...LOCATION_TYPES)
    .default(PickupLocationType.POS_WISMA_SANI)
    .messages({
      'any.only': `location_type harus salah satu dari: ${LOCATION_TYPES.join(', ')}.`,
    }),
  pickup_location: Joi.when('location_type', {
    is: PickupLocationType.RUMAH,
    then: Joi.string().trim().min(5).max(300).required().messages({
      'string.empty': 'Alamat atau patokan rumah wajib diisi.',
      'string.min': 'Alamat atau patokan rumah minimal 5 karakter.',
      'string.max': 'Alamat jemput maksimal 300 karakter.',
      'any.required': 'Alamat atau patokan rumah wajib diisi.',
    }),
    otherwise: Joi.string().trim().max(300).allow('').default(''),
  }),
  bag_type: Joi.string()
    .valid(...BAG_TYPES)
    .default(PickupBagType.TOTEBAG_JB)
    .messages({
      'any.only': `bag_type harus salah satu dari: ${BAG_TYPES.join(', ')}.`,
    }),
  bag_label: Joi.string().trim().max(100).allow('').default(''),
  checklist: Joi.array().items(checklistEntrySchema).max(30).default([]),
  total_pieces: Joi.number().integer().min(0).max(5000).optional(),
  detected_satuan: Joi.array().items(detectedSatuanSchema).max(30).default([]),
  note: Joi.string().trim().max(1000).allow(null, '').default(''),
  ai_tags: Joi.array().items(aiTagSchema).max(20).default([]),
  source: Joi.string()
    .valid(...PICKUP_SOURCES)
    .default(PickupRequestSource.PUBLIC_FORM),
});

export const validateCreatePickup: RequestHandler = (req, res, next) => {
  const { error: validationError, value } = createPickupSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true,
    context: { allowEmptyPhone: Boolean(req.user) },
  });

  if (validationError) {
    const formattedErrors = validationError.details.map((detail) => ({
      field: detail.path.join('.'),
      message: detail.message.replace(/['"]/g, ''),
    }));
    sendError(res, {
      statusCode: 400,
      message: 'Validasi permintaan pick-up tidak sesuai ketentuan.',
      errors: formattedErrors,
    });
    return;
  }

  req.body = value;
  next();
};

export const listPickupsQuerySchema = Joi.object({
  status: Joi.string()
    .valid(...PICKUP_STATUSES)
    .messages({
      'any.only': `status harus salah satu dari: ${PICKUP_STATUSES.join(', ')}.`,
    }),
});

export const pickupIdParamSchema = Joi.object({
  id: Joi.string().uuid().required().messages({
    'string.guid': 'Format ID permintaan pick-up harus berupa UUID yang valid.',
    'any.required': 'ID permintaan pick-up wajib disertakan.',
  }),
});

export const updatePickupStatusSchema = Joi.object({
  status: Joi.string()
    .valid(...PICKUP_STATUSES)
    .required()
    .messages({
      'any.only': `status harus salah satu dari: ${PICKUP_STATUSES.join(', ')}.`,
      'any.required': 'status tujuan wajib diisi.',
    }),
});
