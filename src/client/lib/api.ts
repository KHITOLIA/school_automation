const TOKEN_KEY = 'edupulse_jwt_token';
const USER_KEY = 'edupulse_user';
const ACTIVE_SCHOOL_KEY = 'edupulse_active_school';

export const ANDROID_APK_WORKFLOW_URL = 'https://github.com/KHITOLIA/school_automation/actions/workflows/android-apk.yml';

export function isPwaStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  const isCap = Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
      (window.navigator as any).standalone ||
      isCap ||
      window.location.protocol === 'capacitor:'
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

export interface UserSession {
  id: number;
  name: string;
  email: string;
  role: 'super_admin' | 'admin' | 'teacher' | 'admission' | 'accounts';
  schoolId: number | null;
  schoolSlug?: string | null;
  schoolName?: string | null;
  phone?: string;
  subjects?: string;
}

export interface ActiveSchoolContext {
  id: number;
  name: string;
  slug: string;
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

export function getActiveSchool(): ActiveSchoolContext | null {
  const raw = localStorage.getItem(ACTIVE_SCHOOL_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ActiveSchoolContext;
  } catch {
    return null;
  }
}

export function setActiveSchool(school: ActiveSchoolContext | null): void {
  if (school) {
    localStorage.setItem(ACTIVE_SCHOOL_KEY, JSON.stringify(school));
  } else {
    localStorage.removeItem(ACTIVE_SCHOOL_KEY);
  }
}

export function saveAuth(token: string, user: UserSession): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  if (user.role !== 'super_admin') {
    localStorage.removeItem(ACTIVE_SCHOOL_KEY);
  }
}

export function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(ACTIVE_SCHOOL_KEY);
}

async function request<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const user = getStoredUser();
  const activeSchool = getActiveSchool();
  const headers = new Headers(init.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (user?.role === 'super_admin' && activeSchool?.id) {
    headers.set('X-School-Id', String(activeSchool.id));
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...init, headers });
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

export function formatDispatchResult(
  res: {
    sentCount?: number;
    simulatorCount?: number;
    failedCount?: number;
    warning?: string | null;
    errors?: Array<{ phone: string; error: string }>;
  } | null | undefined,
  realSentMessage: string
): { ok: boolean; message: string } {
  const sent = Number(res?.sentCount || 0);
  const sim = Number(res?.simulatorCount || 0);
  const failed = Number(res?.failedCount || 0);

  if (failed > 0 && sent === 0) {
    const firstErr = res?.errors?.[0]?.error || res?.warning || 'WhatsApp delivery failed.';
    return {
      ok: false,
      message: `WhatsApp failed for ${failed} parent(s): ${firstErr}`,
    };
  }
  if (failed > 0) {
    const firstErr = res?.errors?.[0]?.error || 'Check Automation Logs.';
    return {
      ok: false,
      message: `Sent to ${sent} parent(s), FAILED for ${failed}: ${firstErr}`,
    };
  }
  if (sim > 0 && sent === 0) {
    return {
      ok: true,
      message: `Saved in Portal Simulator (${sim} parent${sim > 1 ? 's' : ''}) — NOT sent to real WhatsApp because Simulator Mode is active. Configure Twilio or Meta in School & API Setup for real delivery.`,
    };
  }
  return { ok: true, message: realSentMessage };
}
