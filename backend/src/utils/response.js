/**
 * Standard API Response Helper
 * Memastikan seluruh respons Express Gateway memiliki struktur konsisten:
 * {
 *   status: "success" | "error" | "processing",
 *   message: string,
 *   data?: object | array | null,
 *   errors?: array | object | null,
 *   meta?: object | null
 * }
 */

const success = (res, { statusCode = 200, message = 'Berhasil', data = null, meta = null }) => {
  const responseBody = {
    status: 'success',
    message,
    data,
  };

  if (meta) {
    responseBody.meta = meta;
  }

  return res.status(statusCode).json(responseBody);
};

const error = (res, { statusCode = 500, message = 'Terjadi kesalahan pada server', errors = null }) => {
  const responseBody = {
    status: 'error',
    message,
  };

  if (errors) {
    responseBody.errors = errors;
  }

  return res.status(statusCode).json(responseBody);
};

const processing = (res, { statusCode = 202, message = 'Sedang diproses', data = null }) => {
  return res.status(statusCode).json({
    status: 'processing',
    message,
    data,
  });
};

module.exports = {
  success,
  error,
  processing,
};
