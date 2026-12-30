import axios from 'axios';

// Connect dynamically to backend API
const getBaseURL = () => {
  // 1. Explicit Vite environment variable from .env.production / .env.development
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL;
  }
  // 2. Runtime browser check
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    // Strictly Localhost Development
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return 'http://127.0.0.1:8000';
    }
    // Production: VPS IP or ssgpdashboard.in domain
    return window.location.origin || 'https://ssgpdashboard.in';
  }
  return 'https://ssgpdashboard.in';
};

export const api = axios.create({
  baseURL: getBaseURL(),
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

// Request Interceptor: Attach JWT Token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('siri_auth_token');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Handle auth expiration, transient 502/503 retries & formatted errors
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config as (typeof error.config & { _retried502?: boolean }) | undefined;
    const statusCode = error.response?.status;
    if (
      config &&
      !config._retried502 &&
      (config.method || '').toLowerCase() === 'get' &&
      (statusCode === 502 || statusCode === 503)
    ) {
      config._retried502 = true;
      await new Promise((resolve) => setTimeout(resolve, 800));
      return api.request(config);
    }

    if (error.response) {
      const status = error.response.status;
      const data = error.response.data;
      const errorMsg =
        typeof data?.detail === 'string'
          ? data.detail
          : typeof data?.message === 'string'
            ? data.message
            : 'An unexpected server error occurred.';

      const isSilent = Boolean(error.config?.headers?.['X-Silent-Error']);
      if (status === 401) {
        // Clear expired token and redirect to appropriate login if not already on login or root
        const pathname = window.location.pathname;
        if (
          pathname !== '/login' &&
          pathname !== '/' &&
          !pathname.startsWith('/admin/login') &&
          !pathname.startsWith('/telecaller/login') &&
          !pathname.startsWith('/feedback/')
        ) {
          localStorage.removeItem('siri_auth_token');
          localStorage.removeItem('siri_admin_refresh_token');
          localStorage.removeItem('siri_auth_user');
          localStorage.removeItem('siri_auth_expires_at');
          localStorage.removeItem('siri_auth_timestamp');
          window.location.href = pathname.startsWith('/admin')
            ? '/admin/login'
            : pathname.startsWith('/telecaller')
              ? '/telecaller/login'
              : '/login';
        }
      } else if (!isSilent && status >= 400 && status !== 404 && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('api:error', { detail: { message: errorMsg } }));
      }
    } else if (!error.config?.headers?.['X-Silent-Error'] && error.request && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('api:error', {
          detail: { message: 'Unable to connect to backend server. Please verify backend is running.' },
        })
      );
    }
    return Promise.reject(error);
  }
);

export default api;
