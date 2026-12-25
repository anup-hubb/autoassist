import axios from 'axios';

const api = axios.create({
  baseURL: (import.meta.env.PROD && import.meta.env.VITE_API_URL) || '/api',
  timeout: 10000,
});

api.interceptors.request.use(config => {
  const publicRequest = ['/auth/login', '/auth/register'].includes(config.url);
  const token = publicRequest ? null : localStorage.getItem('token');
  if (token && !config.headers.Authorization) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(undefined, error => {
  const authorization = error.config?.headers?.Authorization;
  const token = localStorage.getItem('token');
  if (error.response?.status === 401 && token && authorization === `Bearer ${token}` &&
      error.config?.url !== '/auth/change-password') {
    clearSession();
    window.dispatchEvent(new Event('session-expired'));
  }
  return Promise.reject(error);
});

export function clearSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

async function request(method, url, { data, params, field, headers } = {}) {
  try {
    const { data: body } = await api.request({ method, url, data, params, headers });
    if (!body || typeof body !== 'object') {
      throw new Error('The server returned an unexpected response.');
    }
    if (body.success === false) throw new Error(body.error || 'The request failed.');
    const payload = body.success === true && 'data' in body ? body.data : body;
    return { success: true, data: field ? payload[field] : payload };
  } catch (error) {
    const details = error.response?.data;
    const validation = details?.errors || details?.details;
    const message = Object.values(validation || {}).find(value => typeof value === 'string') ||
      details?.error || details?.message ||
      (error.code === 'ERR_NETWORK' || error.response?.status === 502 ||
       error.response?.status === 503 || error.code === 'ECONNABORTED'
        ? 'The service is unavailable right now. Try again in a moment.'
        : error.message);
    error.message = message;
    throw error;
  }
}

export const authAPI = {
  login: (email, password) => request('post', '/auth/login', { data: { email, password } }),
  register: data => request('post', '/auth/register', { data }),
  logout: token => request('post', '/auth/logout', { headers: { Authorization: `Bearer ${token}` } }),
  getProfile: () => request('get', '/auth/profile', { field: 'user' }),
  changePassword: (currentPassword, newPassword) =>
    request('post', '/auth/change-password', { data: { currentPassword, newPassword } }),
};

function resource(path, collection, item) {
  return {
    getAll: params => request('get', path, { params, field: collection }),
    getById: id => request('get', `${path}/${id}`, { field: item }),
    create: data => request('post', path, { data, field: item }),
    update: (id, data) => request('put', `${path}/${id}`, { data, field: item }),
    delete: id => request('delete', `${path}/${id}`),
  };
}

export const appointmentsAPI = resource('/appointments', 'appointments', 'appointment');
export const inventoryAPI = resource('/inventory', 'inventory', 'item');
export const vehiclesAPI = resource('/vehicles', 'vehicles', 'vehicle');
export const partsAPI = resource('/parts-requests', 'requests', 'request');
export const usersAPI = {
  ...resource('/users', 'users', 'user'),
  promoteToMechanic: data => request('post', '/users/promote', { data, field: 'user' }),
  getPendingMechanics: () => request('get', '/users/pending-mechanics', { field: 'registrations' }),
  reviewMechanic: (id, action) => request('put', `/users/${id}/review-mechanic`, { data: { action }, field: 'mechanic' }),
};
export const mechanicsAPI = {
  getAll: () => request('get', '/mechanics', { field: 'mechanics' }),
  getById: id => request('get', `/mechanics/${id}`, { field: 'mechanic' }),
  getAppointments: (id, params) =>
    request('get', `/mechanics/${id}/appointments`, { params, field: 'appointments' }),
};
