/**
 * Joi Validation Middleware
 * Memvalidasi payload request (body, query, params) menggunakan skema Joi.
 * Mengembalikan respons terstruktur status: "error" dengan daftar pesan validasi bahasa Indonesia.
 */

const { error } = require('../utils/response');

const validate = (schema, property = 'body') => {
  return (req, res, next) => {
    const { error: validationError, value } = schema.validate(req[property], {
      abortEarly: false,     // Tampilkan semua error validasi
      stripUnknown: true,   // Hapus properti yang tidak terdefinisi di skema
    });

    if (validationError) {
      const formattedErrors = validationError.details.map((detail) => ({
        field: detail.path.join('.'),
        message: detail.message.replace(/['"]/g, ''),
      }));

      return error(res, {
        statusCode: 400,
        message: 'Validasi input tidak sesuai ketentuan',
        errors: formattedErrors,
      });
    }

    // Assign sanitized value kembali ke req object
    req[property] = value;
    return next();
  };
};

module.exports = validate;
