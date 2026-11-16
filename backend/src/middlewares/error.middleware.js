/**
 * Global Error Handler Middleware
 * Menangani error dari Prisma ORM, validasi Joi, jaringan microservice, dan error tak terduga.
 */

const { error } = require('../utils/response');

const errorHandler = (err, req, res, next) => {
  console.error('[Global Error Logger]:', err);

  // 1. Tangani Error Prisma P2002 (Unique Constraint Violation)
  if (err.code === 'P2002') {
    const targetField = err.meta?.target ? err.meta.target.join(', ') : 'bidang unik';
    return error(res, {
      statusCode: 409,
      message: `Data dengan ${targetField} tersebut sudah terdaftar di sistem.`,
      errors: [{ field: targetField, message: 'Nilai harus unik dan tidak boleh duplikat.' }],
    });
  }

  // 2. Tangani Error Prisma P2025 (Record Not Found)
  if (err.code === 'P2025') {
    return error(res, {
      statusCode: 404,
      message: 'Data yang dicari tidak ditemukan di basis data.',
    });
  }

  // 3. Tangani Error Prisma P2003 (Foreign Key Constraint Failed)
  if (err.code === 'P2003') {
    return error(res, {
      statusCode: 400,
      message: 'Relasi data tidak valid. ID referensi yang dimasukkan tidak ditemukan.',
    });
  }

  // 4. Tangani Error Jaringan Axios (Microservice AI / DS Down)
  if (err.isAxiosError) {
    return error(res, {
      statusCode: 503,
      message: 'Layanan AI/Data Science sedang tidak dapat dijangkau. Silakan coba kembali atau gunakan estimasi standar.',
      errors: [{ message: err.message }],
    });
  }

  // 5. Error JSON Body Parser Syntax Error
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return error(res, {
      statusCode: 400,
      message: 'Format payload JSON pada request body tidak valid.',
    });
  }

  // 6. Default Server Error
  const statusCode = err.statusCode || 500;
  const message = err.message || 'Terjadi kesalahan internal pada server.';

  return error(res, {
    statusCode,
    message,
    errors: process.env.NODE_ENV === 'development' ? err.stack : undefined,
  });
};

module.exports = errorHandler;
