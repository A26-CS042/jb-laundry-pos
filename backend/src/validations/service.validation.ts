import Joi from 'joi';

export const serviceIdParam = Joi.object({
  id: Joi.string().uuid().required().messages({
    'string.guid': 'ID layanan harus berupa UUID yang valid.',
    'any.required': 'ID layanan wajib diisi.',
  }),
});

export const listServicesQuery = Joi.object({
  include_inactive: Joi.boolean().truthy('true').falsy('false').default(false).messages({
    'boolean.base': "Parameter 'include_inactive' harus bernilai boolean (true/false).",
  }),
});

export const updateService = Joi.object({
  name: Joi.string().trim().min(3).max(100),
  price: Joi.number().integer().min(0).messages({
    'number.min': 'Harga layanan tidak boleh negatif.',
    'number.integer': 'Harga layanan harus berupa bilangan bulat Rupiah.',
  }),
  default_duration_hours: Joi.number().integer().allow(null).messages({
    'number.integer': 'Durasi SLA harus berupa bilangan bulat jam.',
  }),
  is_active: Joi.boolean(),
})
  .min(1)
  .messages({
    'object.min': 'Minimal satu bidang harus dikirimkan untuk memperbarui layanan.',
  });

export default {
  serviceIdParam,
  listServicesQuery,
  updateService,
};
