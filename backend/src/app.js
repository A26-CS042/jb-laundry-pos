/**
 * Express Application Configuration
 * Menyiapkan middleware keamanan, CORS, parser JSON, logging, router v1, dan global error handler.
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const { CLIENT_ORIGIN, NODE_ENV } = require('./config/env');
const v1Router = require('./routes/v1');
const errorHandler = require('./middlewares/error.middleware');
const { error } = require('./utils/response');

const app = express();

// 1. Keamanan Header HTTP
app.use(helmet());

// 2. Konfigurasi Cross-Origin Resource Sharing (CORS)
app.use(
  cors({
    origin: CLIENT_ORIGIN || '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    credentials: true,
  })
);

// 3. Logger HTTP Request
if (NODE_ENV !== 'test') {
  app.use(morgan(NODE_ENV === 'development' ? 'dev' : 'combined'));
}

// 4. Body Parser
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// 5. Root Route Welcome
app.get('/', (req, res) => {
  res.json({
    name: 'JB Laundry POS & Rekap Kas Otomatis MVP - Backend Gateway API',
    team: 'A26-CS042',
    author: 'Daffa Ramadhia Nova (FS)',
    documentation: '/api/v1/health',
    status: 'online',
  });
});

// 6. Mount API v1 Router
app.use('/api/v1', v1Router);

// 7. 404 Not Found Handler
app.use((req, res) => {
  return error(res, {
    statusCode: 404,
    message: `Rute '${req.method} ${req.originalUrl}' tidak ditemukan pada server ini.`,
  });
});

// 8. Global Error Handler
app.use(errorHandler);

module.exports = app;
