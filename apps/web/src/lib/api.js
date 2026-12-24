export const API_ORIGIN = (import.meta.env.VITE_API_URL || "").replace(
  /\/$/,
  "",
);
export const CRM_URL = (import.meta.env.VITE_CRM_URL || "").replace(/\/$/, "");
export const apiUrl = (path) =>
  `${API_ORIGIN}/api${path.startsWith("/") ? path : `/${path}`}`;
export const assetUrl = (path) =>
  !path
    ? ""
    : /^https?:\/\//.test(path)
      ? path
      : `${API_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
export const socketOrigin = () => API_ORIGIN || window.location.origin;
export function getToken() {
  return localStorage.getItem("meridian_token");
}
export function clearSession() {
  localStorage.removeItem("meridian_token");
  localStorage.removeItem("meridian_user");
}

// Exchange the signed-in website session for a one-time CRM handoff code.
export async function requestCrmHandoff() {
  const token = getToken();
  const res = await fetch(apiUrl("/auth/crm-handoff"), {
    method: "POST",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: "include",
  });

  let data = {};
  try {
    data = await res.json();
  } catch {
    /* non-JSON error body */
  }

  if (!res.ok || !data.code || !data.crmOrigin) {
    const err = new Error(data.message || "CRM handoff is unavailable.");
    err.status = res.status;
    err.code = data.code;
    throw err;
  }

  return { code: data.code, crmOrigin: data.crmOrigin };
}

async function crmAuthRequest(crmOrigin, path, body) {
  let res;
  try {
    res = await fetch(`${crmOrigin}/api/v1${path}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      credentials: "include",
      body: JSON.stringify(body),
    });
  } catch (cause) {
    const err = new Error(
      "Could not reach Meridian CRM. Check your connection and retry.",
    );
    err.name = "TypeError";
    err.cause = cause;
    throw err;
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    /* non-JSON error body */
  }

  if (!res.ok) {
    const err = new Error(
      data?.error?.message ||
        data?.message ||
        "Meridian CRM could not complete sign-in.",
    );
    err.status = res.status;
    err.code = data?.error?.code;
    throw err;
  }

  return data;
}

export function consumeCrmHandoff(crmOrigin, code) {
  return crmAuthRequest(crmOrigin, "/auth/website/handoff", { code });
}

export function verifyCrmMfa(crmOrigin, challengeToken, code) {
  return crmAuthRequest(crmOrigin, "/auth/mfa/verify", {
    challengeToken,
    code,
  });
}

/** Checks whether a previous attempt already established the CRM session for this email. */
export async function hasCrmSession(crmOrigin, expectedEmail) {
  if (!crmOrigin || !expectedEmail) return false;
  try {
    const refreshed = await fetch(`${crmOrigin}/api/v1/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!refreshed.ok) return false;
    const session = await refreshed.json().catch(() => ({}));
    if (!session?.accessToken) return false;

    const me = await fetch(`${crmOrigin}/api/v1/auth/me`, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${session.accessToken}`,
      },
      credentials: "include",
    });
    if (!me.ok) return false;
    const profile = await me.json().catch(() => ({}));
    return (
      typeof profile?.user?.email === "string" &&
      profile.user.email.toLowerCase() === expectedEmail.trim().toLowerCase()
    );
  } catch {
    return false;
  }
}

// Public demo visit counts, stored server-side.
export async function fetchDemos() {
  const res = await fetch(apiUrl("/demos"), {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error("Unable to load demo stats.");

  let data = {};
  try {
    data = await res.json();
  } catch {
    /* non-JSON error body */
  }

  return Array.isArray(data.items) ? data.items : [];
}

// Create a website account. The user comes back unverified; no token is stored.
export async function registerAccount({ name, email, password }) {
  const res = await fetch(apiUrl("/auth/register"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name, email, password }),
  });

  let data = {};
  try {
    data = await res.json();
  } catch {
    /* non-JSON error body */
  }

  if (!res.ok) {
    const err = new Error(
      data.message || "Unable to create your account. Please try again.",
    );
    err.status = res.status;
    throw err;
  }

  return data;
}

// Fire-and-forget visit ping for a demo environment.
export async function trackDemoVisit(key) {
  if (!key) return;
  await fetch(apiUrl(`/demos/${encodeURIComponent(key)}/visit`), {
    method: "POST",
  });
}
