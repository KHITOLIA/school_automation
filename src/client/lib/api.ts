const TOKEN_KEY = 'edupulse_jwt_token';
const USER_KEY = 'edupulse_user';
const SERVER_URL_KEY = 'edupulse_server_url';

export const DEFAULT_MOBILE_SERVER_URL = 'https://edupulse-school-automation-production.up.railway.app';
export const ANDROID_APK_WORKFLOW_URL = 'https://github.com/KHITOLIA/school_automation/actions/workflows/android-apk.yml';

export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
    return true;
  }
  return window.location.protocol === 'capacitor:';
}

export function isPwaStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
      (window.navigator as any).standalone ||
      isNativeApp()
  );
}

let deferredInstallPrompt: any = null;
let pwaCaptureInitialized = false;
const installListeners = new Set<(prompt: any) => void>();

function notifyInstallListeners() {
  for (const cb of installListeners) {
    try {
      cb(deferredInstallPrompt);
    } catch {
      // Ignore subscriber errors
    }
  }
}

/** Captures Chrome's early beforeinstallprompt event before React mounts. */
export function initPwaInstallCapture(): void {
  if (typeof window === 'undefined' || pwaCaptureInitialized) return;
  pwaCaptureInitialized = true;
  window.addEventListener('beforeinstallprompt', (e: any) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    notifyInstallListeners();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    notifyInstallListeners();
  });
}

export function getDeferredInstallPrompt(): any {
  return deferredInstallPrompt;
}

export function clearDeferredInstallPrompt(): void {
  deferredInstallPrompt = null;
  notifyInstallListeners();
}

export function subscribeInstallPrompt(cb: (prompt: any) => void): () => void {
  installListeners.add(cb);
  cb(deferredInstallPrompt);
  return () => {
    installListeners.delete(cb);
  };
}

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const custom = localStorage.getItem(SERVER_URL_KEY);
    if (custom) return custom.replace(/\/+$/, '');
  }
  const envBase = (import.meta as any).env?.VITE_API_BASE_URL;
  if (typeof envBase === 'string' && envBase.trim()) {
    return envBase.trim().replace(/\/+$/, '');
  }
  if (isNativeApp()) {
    return DEFAULT_MOBILE_SERVER_URL;
  }
  return '';
}

export function setCustomServerUrl(url: string): void {
  const cleaned = url.trim().replace(/\/+$/, '');
  if (cleaned) {
    localStorage.setItem(SERVER_URL_KEY, cleaned);
  } else {
    localStorage.removeItem(SERVER_URL_KEY);
  }
}

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalized}`;
}

export interface UserSession {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'teacher' | 'admission' | 'accounts';
  phone?: string;
  subjects?: string;
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): UserSession | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserSession;
  } catch {
    return null;
  }
}

export function saveAuth(token: string, user: UserSession): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function request<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(apiUrl(path), { ...init, headers });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    if (res.status === 401 && !path.includes('/auth/login')) {
      clearAuth();
      window.location.href = '/login';
    }
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  get: <T = any>(path: string) => request<T>(path),
  post: <T = any>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined }),
  put: <T = any>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PUT', body: body !== undefined ? JSON.stringify(body) : undefined }),
  patch: <T = any>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T = any>(path: string) => request<T>(path, { method: 'DELETE' }),
  uploadFile: async (file: File, category: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', category);
    return request<{ id: string; name: string; mimeType: string; sizeBytes: number; url: string }>('/api/files/upload', {
      method: 'POST',
      body: fd,
    });
  },
};

export function formatINR(amount: number | string): string {
  const num = Number(amount || 0);
  return `₹${num.toLocaleString('en-IN')}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface DispatchOutcome {
  ok: boolean;
  message: string;
}

export function formatDispatchResult(res: any, successMessage: string): DispatchOutcome {
  if (res?.warning) {
    return { ok: false, message: res.warning };
  }
  if ((res?.failedCount || 0) > 0) {
    return {
      ok: false,
      message: `${res.failedCount} message(s) failed to deliver on WhatsApp${res.errors?.[0] ? `: ${res.errors[0]}` : '.'}`,
    };
  }
  if ((res?.simulatorCount || 0) > 0 && (res?.sentCount || 0) === 0) {
    return {
      ok: false,
      message: 'Saved in portal, but WhatsApp is in Simulator Mode (not sent to real WhatsApp). Connect Twilio or Meta in School & API Setup.',
    };
  }
  return { ok: true, message: successMessage };
}
