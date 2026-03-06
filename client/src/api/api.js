import axios from "axios";

// Create instance
const api = axios.create({
  baseURL: "/api",
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true, // Crucial for sending HttpOnly cookies
});

// Variable to prevent infinite loops if refresh fails
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

// Request interceptor — attach JWT access token if available in memory
api.interceptors.request.use(
  (config) => {
    // We will inject the token through a closure from AuthContext or simply skip it if managed centrally.
    // For React context patterns, it's sometimes better to have the context provide the token.
    // But since `api` is a module, we can expose a setter.
    if (window.memoryToken) {
      config.headers.Authorization = `Bearer ${window.memoryToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// Response interceptor — handle 401 globally with silent refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // If a 401 occurs and it's NOT the auth explicitly failing (like bad password)
    // and we haven't already retried this original request
    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url.includes("/auth/login")
    ) {
      if (isRefreshing) {
        // If already refreshing, wait for it to finish and then retry
        return new Promise(function (resolve, reject) {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = "Bearer " + token;
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        // Attempt to get a new token from cookie
        const { data } = await axios.post(
          "/api/auth/refresh",
          {},
          {
            withCredentials: true,
            headers: { "Content-Type": "application/json" },
          },
        );

        const newToken = data.token;
        window.memoryToken = newToken; // Update in-memory token
        originalRequest.headers.Authorization = "Bearer " + newToken;

        processQueue(null, newToken);

        return api(originalRequest);
      } catch (err) {
        processQueue(err, null);
        // Refresh failed (token expired/revoked) -> force logout
        window.memoryToken = null;

        // Let context gracefully handle state resets via React Router
        if (typeof window.triggerLogout === "function") {
          window.triggerLogout();
        }

        return Promise.reject(err);
      } finally {
        isRefreshing = false; // Always clear lock safely
      }
    }

    return Promise.reject(error);
  },
);

export const setToken = (token) => {
  window.memoryToken = token;
};

export default api;
