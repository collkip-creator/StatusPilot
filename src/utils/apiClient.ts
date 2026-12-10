const API_BASE_STORAGE_KEY = 'statuspilot_api_base_url';

export function isNativeCapacitorApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (
    window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean };
    }
  ).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return (
    window.location.protocol === 'capacitor:' ||
    (window.location.hostname === 'localhost' && !window.location.port)
  );
}

export function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function getConfiguredApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(API_BASE_STORAGE_KEY);
    if (saved && saved.trim()) {
      return normalizeBaseUrl(saved);
    }
  }
  const envUrl =
    (import.meta as unknown as { env?: { VITE_API_BASE_URL?: string } }).env
      ?.VITE_API_BASE_URL ?? '';
  return envUrl ? normalizeBaseUrl(envUrl) : '';
}

export function setConfiguredApiBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const normalized = normalizeBaseUrl(url);
  if (!normalized) {
    window.localStorage.removeItem(API_BASE_STORAGE_KEY);
  } else {
    window.localStorage.setItem(API_BASE_STORAGE_KEY, normalized);
  }
}

export function resolveApiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getConfiguredApiBaseUrl();
  if (base) return `${base}${cleanPath}`;
  return cleanPath;
}

export async function postApiJson<T>(path: string, body: unknown): Promise<T> {
  const isNative = isNativeCapacitorApp();
  const base = getConfiguredApiBaseUrl();

  if (isNative && !base) {
    throw new Error(
      'This Android APK runs offline without a local AI server. To use AI Analysis inside the APK, publish your StatusPilot web app and enter its HTTPS server URL in Settings > Hosted Server URL (or use the browser/PWA app).',
    );
  }

  const url = resolveApiUrl(path);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      isNative
        ? `Unable to reach your StatusPilot server at ${base}. Check your internet connection and Hosted Server URL in Settings.`
        : 'Network error while contacting the StatusPilot AI server. Please try again.',
    );
  }

  const contentType = res.headers.get('content-type') || '';
  const rawText = await res.text();

  if (!contentType.includes('application/json')) {
    const trimmed = rawText.trim().toLowerCase();
    if (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html')) {
      throw new Error(
        isNative
          ? 'The configured server URL returned an HTML page instead of JSON. Ensure your published StatusPilot server allows public /api access and has no login wall.'
          : 'Received an HTML page instead of a JSON API response. Please refresh the app or try again.',
      );
    }
    throw new Error(`Unexpected response format (${res.status}) from AI endpoint.`);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error('Server returned malformed JSON. Please retry.');
  }

  if (!res.ok) {
    const msg =
      typeof parsed.error === 'string' && parsed.error
        ? parsed.error
        : `AI request failed (${res.status}).`;
    throw new Error(msg);
  }

  return parsed as T;
}

export async function testBackendConnection(
  candidateBaseUrl?: string,
): Promise<{ ok: boolean; message: string }> {
  const base = candidateBaseUrl
    ? normalizeBaseUrl(candidateBaseUrl)
    : getConfiguredApiBaseUrl();

  if (isNativeCapacitorApp() && !base) {
    return {
      ok: false,
      message: 'Enter your published StatusPilot HTTPS server URL first.',
    };
  }

  const healthUrl = base ? `${base}/api/health` : '/api/health';
  try {
    const res = await fetch(healthUrl, {
      headers: { Accept: 'application/json' },
    });
    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        message:
          'Server returned HTML instead of JSON. Make sure the URL points to a publicly accessible StatusPilot server.',
      };
    }
    const json = JSON.parse(text) as { ok?: boolean; service?: string };
    if (res.ok && json.ok) {
      return {
        ok: true,
        message: `Connected to ${json.service || 'StatusPilot'} API server.`,
      };
    }
    return { ok: false, message: `Health check returned status ${res.status}.` };
  } catch {
    return {
      ok: false,
      message: 'Could not reach the server. Check the URL and network access.',
    };
  }
}
