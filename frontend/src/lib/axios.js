/**
 * Instance Axios Frontend
 * 
 * ATURAN ARSITEKTUR KETAT:
 * Frontend DILARANG memanggil endpoint FastAPI (AI/DS) secara langsung.
 * Seluruh pemanggilan jaringan WAJIB melewati Backend Express.js (/api/v1/...)
 * yang bertindak sebagai Backend Gateway.
 */

import axios from 'axios';

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

const apiClient = axios.create({
  baseURL: apiBaseUrl,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
});

// Interceptor Request: Sisipkan token autentikasi jika ada
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Interceptor Response: Standarisasi penanganan error
apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const customError = {
      message: error.response?.data?.message || 'Terjadi gangguan koneksi ke server backend.',
      status: error.response?.data?.status || 'error',
      errors: error.response?.data?.errors || null,
      statusCode: error.response?.status || 500,
    };
    return Promise.reject(customError);
  }
);

export default apiClient;
