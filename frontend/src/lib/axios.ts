/**
 * Instance Axios Frontend
 * 
 * ATURAN ARSITEKTUR KETAT:
 * Frontend DILARANG memanggil endpoint FastAPI (AI/DS) secara langsung.
 * Seluruh pemanggilan jaringan WAJIB melewati Backend Express.js (/api/v1/...)
 * yang bertindak sebagai Backend Gateway.
 */

import axios, { AxiosInstance, InternalAxiosRequestConfig, AxiosResponse, AxiosError } from 'axios';

const apiBaseUrl: string = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

export const apiClient: AxiosInstance = axios.create({
  baseURL: apiBaseUrl,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error: unknown) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response: AxiosResponse) => response.data,
  (error: AxiosError<{ message?: string; status?: string; errors?: unknown }>) => {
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
