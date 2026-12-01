import axios from 'axios';
import type { AxiosInstance } from 'axios';

// Gọi API qua chính domain của frontend: `/_api/...` được Pages Function ở
// `functions/_api/[[path]].js` chuyển tiếp về backend. Cùng origin nên không còn
// gọi chéo domain, và người dùng không nhìn thấy tên miền backend.
//
// Để trống phần origin (đường dẫn tương đối) chứ không ghi cứng
// `https://hr.elani.com.vn/_api`: như vậy bản preview của Pages và môi trường
// local đều tự trỏ về chính nó, không vô tình đâm vào production.
//
// Backend cũ vẫn sống ở https://alan-hrm.amcare.vn — muốn quay lại thì đổi dòng
// dưới về đúng tên miền đó, không cần gỡ Pages Function.
export const API_BASE_URL = '/_api';
//export const API_BASE_URL = 'https://alan-hrm.amcare.vn';
//export const API_BASE_URL = 'https://app-uat.amcare.vn';
//export const API_BASE_URL = 'http://localhost:8000';
// Create axios instance for Management API
export const managementApi: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 300000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// ... rest of the file

// Request interceptor for Management API
managementApi.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('accessToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor for Management API with auto-refresh
managementApi.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Nếu 401 và chưa retry
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      try {
        const refreshToken = localStorage.getItem('refreshToken');
        
        if (!refreshToken) {
          console.log('❌ No refresh token available');
          throw new Error('No refresh token available');
        }

        console.log('🔄 Attempting to refresh token...');

        // Call refresh endpoint (KHÔNG dùng managementApi để tránh loop)
        const { data } = await axios.post(`${API_BASE_URL}/api-hrm/users/token/refresh/`, {
          refresh: refreshToken,
        });

        console.log('✅ Token refreshed successfully');

        // Save new access token
        localStorage.setItem('accessToken', data.access);
        
        // Optional: Update refresh token if backend rotates it
        if (data.refresh) {
          localStorage.setItem('refreshToken', data.refresh);
        }

        // Retry original request with new token
        originalRequest.headers.Authorization = `Bearer ${data.access}`;
        return managementApi(originalRequest);
        
      } catch (refreshError: any) {
        console.error('❌ Token refresh failed:', refreshError);

        // Phiên đăng nhập giữ tối đa 10 ngày (backend AUTH_SESSION_DAYS). Hết hạn
        // thì backend trả 401 cho cả refresh → về trang đăng nhập NGAY. Trước đây
        // chỉ xoá token rồi "để ProtectedRoute xử lý", nhưng ProtectedRoute đọc
        // state React set 1 lần lúc vào trang nên UI vẫn như đang đăng nhập, chỉ
        // báo lỗi khi bấm thao tác. Lỗi mạng / timeout (không có response) thì
        // KHÔNG xoá token, tránh đăng xuất oan vì mất mạng thoáng qua.
        const refreshStatus = refreshError?.response?.status;
        // Chỉ áp cho request ĐÃ gắn token (người đang đăng nhập) — trang công khai
        // (form ứng viên, quên mật khẩu…) gặp 401 thì giữ nguyên như cũ.
        const coPhien = Boolean(originalRequest.headers?.Authorization);
        const phienHetHan =
          !localStorage.getItem('refreshToken') || refreshStatus === 401 || refreshStatus === 403;
        if (coPhien && phienHetHan) {
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
            window.location.href = '/login';
          }
        }
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);
