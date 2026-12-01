#!/usr/bin/env node
// Create/update the crm.meridianstudios.org CNAME to the Meridian tunnel.
// Requires a Cloudflare token with Zone.DNS Edit on meridianstudios.org.
// Reads CLOUDFLARE_API_TOKEN or ~/.cloudflare-dns-token; never prints the token.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ZONE = "meridianstudios.org";
const NAME = `crm.${ZONE}`;
const TARGET = "58b13a14-ce69-484d-aa5a-42d96fba4939.cfargotunnel.com";
const API = "https://api.cloudflare.com/client/v4";
const DRY_RUN = process.env.DRY_RUN === "1";

function readToken() {
  if (process.env.CLOUDFLARE_API_TOKEN?.trim()) {
    return process.env.CLOUDFLARE_API_TOKEN.trim();
  }
  const path = process.env.CLOUDFLARE_TOKEN_FILE
    ? process.env.CLOUDFLARE_TOKEN_FILE
    : join(homedir(), ".cloudflare-dns-token");
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    throw new Error(
      `Cloudflare token not found. Run scripts/set-cloudflare-token.sh or set CLOUDFLARE_API_TOKEN.`,
    );
  }
}

async function cf(path, init = {}) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${readToken()}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) {
    const message = body.errors?.map((error) => error.message).join("; ");
    throw new Error(
      `Cloudflare API ${response.status}: ${message || "request failed"}`,
    );
  }
  return body.result;
}

async function main() {
  const zones = await cf(`/zones?name=${encodeURIComponent(ZONE)}`);
  const zone = zones?.[0];
  if (!zone) {
    throw new Error(
      `Token cannot access zone ${ZONE}; create it with Zone.DNS Edit for this zone.`,
    );
  }

  const records = await cf(
    `/zones/${zone.id}/dns_records?type=CNAME&name=${encodeURIComponent(NAME)}`,
  );
  const existing = records?.[0];
  const payload = {
    type: "CNAME",
    name: NAME,
    content: TARGET,
    proxied: true,
    ttl: 1,
    comment: "Meridian CRM",
  };

  if (existing) {
    const matches =
      existing.content === TARGET &&
      existing.proxied === true &&
      existing.type === "CNAME";
    if (matches) {
      console.log(
        JSON.stringify({
          status: "already-correct",
          name: NAME,
          recordId: existing.id,
          target: TARGET,
          proxied: true,
        }),
      );
      return;
    }
    if (DRY_RUN) {
      console.log(JSON.stringify({ status: "would-update", name: NAME }));
      return;
    }
    const updated = await cf(`/zones/${zone.id}/dns_records/${existing.id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    console.log(
      JSON.stringify({
        status: "updated",
        name: NAME,
        recordId: updated.id,
        target: TARGET,
        proxied: true,
      }),
    );
    return;
  }

  if (DRY_RUN) {
    console.log(JSON.stringify({ status: "would-create", name: NAME }));
    return;
  }
  const created = await cf(`/zones/${zone.id}/dns_records`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  console.log(
    JSON.stringify({
      status: "created",
      name: NAME,
      recordId: created.id,
      target: TARGET,
      proxied: true,
    }),
  );
}

main().catch((error) => {
  console.error(`error: ${error.message}`);
  process.exit(1);
});
