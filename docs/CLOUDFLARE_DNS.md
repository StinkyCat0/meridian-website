# Cloudflare DNS for the CRM

`crm.meridianstudios.org` must be a proxied CNAME to the tunnel:

```text
crm.meridianstudios.org CNAME 58b13a14-ce69-484d-aa5a-42d96fba4939.cfargotunnel.com
```

The tunnel token on this host can only manage `pursueeudaimonia.org`, so the
record must be created in the `meridianstudios.org` zone. There are three safe
methods; use one.

## A. Scoped API token (recommended for automation)

1. Cloudflare dashboard → **My Profile → API Tokens → Create Token**.
2. Use **Create Custom Token**.
3. Permissions: **Zone → DNS → Edit**.
4. Zone Resources: **Include → Specific zone → meridianstudios.org**.
5. Optional: Client IP Address Filtering → `66.253.149.97`.
6. Create the token, then on this host:

```bash
cd /home/ssourin/meridian-project
scripts/set-cloudflare-token.sh   # hidden prompt, writes ~/.cloudflare-dns-token mode 600
node scripts/add-crm-dns.mjs      # idempotent create/update
```

The token is never printed, committed, or placed in a command line. The script
only manages the single `crm` CNAME.

## B. Add the record manually

Cloudflare → `meridianstudios.org` → DNS → Add record:

- Type: `CNAME`
- Name: `crm`
- Target: `58b13a14-ce69-484d-aa5a-42d96fba4939.cfargotunnel.com`
- Proxy: Proxied
- TTL: Auto

## C. Complete Turnstile in a visible browser

Open the dashboard in a normal browser, solve the Turnstile challenge, and add
the record. Automated browsers cannot complete Turnstile and must not attempt to
bypass it.

After the record resolves, the CRM is reachable at
`https://crm.meridianstudios.org`. Verify:

```bash
curl -fsS https://crm.meridianstudios.org/api/v1/health
```
