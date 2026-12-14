// API utility functions
import axios from 'axios'

// Relative by default so requests go through Vite's dev proxy (vite.config.js
// forwards /api -> http://127.0.0.1:5000). A hardcoded absolute URL here would
// bypass that proxy and require the backend to be reachable as a literal
// cross-origin host, which breaks in sandboxed/remote browser contexts.
const API_BASE_URL = import.meta.env.VITE_API_URL || ''

// Create axios instance with base URL
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json'
  }
})

// Add request interceptor for logging
api.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem('schemelens.auth-token.v1')
    if (token) config.headers.Authorization = `Bearer ${token}`
    console.log(`API Request: ${config.method.toUpperCase()} ${config.url}`)
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Add response interceptor for error handling
api.interceptors.response.use(
  (response) => {
    return response
  },
  (error) => {
    if (error.response?.status === 401) sessionStorage.removeItem('schemelens.auth-token.v1')
    console.error('API Error:', error.response?.data || error.message)
    return Promise.reject(error)
  }
)

export default api
