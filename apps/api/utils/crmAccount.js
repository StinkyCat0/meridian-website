// Provision a verified website account into the Meridian CRM.
// Service-to-service only: the shared studio token is sent as a header and is
// never logged or included in error messages.
const DEFAULT_TIMEOUT_MS = 8000;

function websiteAccountUrl(baseUrl) {
  return `${String(baseUrl).replace(/\/+$/, "")}/api/v1/public/website-account`;
}

function buildWorkspaceName(name) {
  const value = String(name || "").trim();
  const suffix = "'s workspace";
  const room = Math.max(0, 80 - suffix.length);
  const base = value.slice(0, Math.min(60, room)) || "Meridian";
  return `${base}${suffix}`;
}

async function provisionCrmAccount(user) {
  const crmUrl = process.env.CRM_URL;
  const token = process.env.STUDIO_API_TOKEN;

  if (!crmUrl || !token) return { skipped: true };

  const timeout = Number(process.env.CRM_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
  const body = {
    name: user.name,
    email: user.email,
    workspaceName: buildWorkspaceName(user.name),
  };

  let response;
  try {
    response = await fetch(websiteAccountUrl(crmUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-meridian-studio-token": token,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (cause) {
    const error = new Error("CRM account provisioning request failed");
    error.status = 502;
    error.statusCode = 502;
    error.cause = cause;
    throw error;
  }

  if (!response.ok) {
    const error = new Error(
      `CRM account provisioning rejected the request with status ${response.status}`,
    );
    error.status = response.status;
    error.statusCode = response.status;
    throw error;
  }

  let account = null;
  try {
    account = await response.json();
  } catch {
    account = null;
  }

  return { ok: true, status: response.status, account };
}

module.exports = { provisionCrmAccount, buildWorkspaceName };
