const TOKEN_KEY = 'nj_admin_token';

export function getAdminToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setAdminToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (options.auth) {
    const token = getAdminToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  // Public
  getPublicSettings: () => request('/api/settings/public'),
  getPublicWorkers: () => request('/api/workers/public'),
  markAttendance: (payload) => request('/api/attendance/mark', { method: 'POST', body: payload }),

  // Auth
  getAuthStatus: () => request('/api/auth/status'),
  login: (password) => request('/api/auth/login', { method: 'POST', body: { password } }),
  checkAdmin: () => request('/api/auth/me', { auth: true }),
  changePassword: (currentPassword, newPassword) =>
    request('/api/auth/change-password', { method: 'POST', auth: true, body: { currentPassword, newPassword } }),

  // Admin Settings
  getSettings: () => request('/api/settings', { auth: true }),
  updateSettings: (payload) => request('/api/settings', { method: 'PUT', auth: true, body: payload }),

  // Admin Workers
  getWorkers: () => request('/api/workers', { auth: true }),
  createWorker: (payload) => request('/api/workers', { method: 'POST', auth: true, body: payload }),
  updateWorker: (id, payload) => request(`/api/workers/${id}`, { method: 'PUT', auth: true, body: payload }),
  enrollWorkerFace: (id, payload) => request(`/api/workers/${id}/enroll-face`, { method: 'POST', auth: true, body: payload }),
  deleteWorker: (id) => request(`/api/workers/${id}`, { method: 'DELETE', auth: true }),

  // Admin Attendance & Reports
  getTodayAttendance: (date) =>
    request(`/api/attendance/today${date ? `?date=${encodeURIComponent(date)}` : ''}`, { auth: true }),
  updateAttendanceNote: (id, payload) =>
    request(`/api/attendance/${id}/note`, { method: 'PATCH', auth: true, body: payload }),
  getReportSummary: ({ from, to, workerId }) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (workerId) params.set('workerId', workerId);
    return request(`/api/reports/summary?${params.toString()}`, { auth: true });
  },
  getAuditLogs: (limit = 100) => request(`/api/reports/audit-logs?limit=${limit}`, { auth: true }),

  downloadCsv: async ({ from, to, workerId }) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (workerId) params.set('workerId', workerId);
    const res = await fetch(`/api/reports/export.csv?${params.toString()}`, {
      headers: { Authorization: `Bearer ${getAdminToken()}` },
    });
    if (!res.ok) throw new Error('Failed to export CSV');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nasir-jump-attendance-${from}-to-${to}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
