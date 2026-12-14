import Joi from 'joi';

export const updateSettings = Joi.object({
  price_rounding_mode: Joi.string().valid('NEAREST', 'FLOOR').messages({
    'any.only': "Mode pembulatan harga harus bernilai 'NEAREST' atau 'FLOOR'.",
  }),
  price_rounding_unit: Joi.number().integer().valid(1, 100, 500, 1000).messages({
    'any.only': 'Unit pembulatan harga harus bernilai 1, 100, 500, atau 1000.',
  }),
})
  .min(1)
  .messages({
    'object.min': 'Minimal satu bidang pengaturan pembulatan harus dikirimkan.',
  });

export default {
  updateSettings,
};
