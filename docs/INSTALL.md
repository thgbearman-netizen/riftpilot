# Installing RiftPilot

RiftPilot has two parts: the desktop client and the local API. The client requires a reachable API and PostgreSQL/Redis for sign-in, messages, and realtime events.

## macOS

### Backend first

1. Install Docker Desktop and Node.js 22+.
2. From the repository:
   ```bash
   pnpm install
   docker compose -f infrastructure/docker-compose.yml up -d
   cp .env.example .env
   ```
3. Fill `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, and Google OAuth values.
4. Run:
   ```bash
   pnpm --filter @riftpilot/server migrate
   pnpm --filter @riftpilot/server start
   curl -sS https://api-production-ced1b700.up.railway.app/health
   ```
5. Install the app:
   - Download from [GitHub Releases](https://github.com/thgbearman-netizen/riftpilot/releases/tag/v0.4.8).
   - Apple Silicon: `RiftPilot-0.4.8-mac-arm64.dmg`
   - Intel: `RiftPilot-0.4.8-mac-x64.dmg`
6. Launch RiftPilot and sign in with Google.
7. Existing accounts sign in directly. A new verified Google identity creates the account immediately and opens the app.

### Google callback

Register exactly:

```text
https://api-production-ced1b700.up.railway.app/v1/auth/google/callback
```

The loopback callback on a random local port is internal. The desktop also supports `riftpilot://auth/callback`.

### Unsigned local build

Local builds are not Developer ID signed. For distribution:

- Apple Developer ID Application certificate
- `notarytool` credentials
- hardened runtime enabled
- `spctl --assess` verification

## Windows

1. Start the backend and make sure the Windows host can reach the API URL.
2. Install:
   - Download from [GitHub Releases](https://github.com/thgbearman-netizen/riftpilot/releases/tag/v0.4.8).
   - NSIS: `RiftPilot-0.4.8-x64-setup.exe`
   - Portable: `RiftPilot-0.4.8-x64-portable.exe`
3. If the API is not on `127.0.0.1:8787`, set `RIFTPILOT_API_URL` for the app process.
4. Allow the API/WebSocket port through Windows Firewall.
5. Sign in with Google.

Windows artifacts are unsigned and SmartScreen may warn. For public distribution use Azure Trusted Signing or an EV certificate.

## Linux development

The backend runs under Node; desktop packaging is currently macOS/Windows. Use `pnpm --filter @riftpilot/desktop dev` for development.

## Troubleshooting

### `Google sign-in is not configured`

Check `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in `apps/server/.env`, then restart the API.

### `redirect_uri_mismatch`

The Google Console redirect must exactly match the server callback, including scheme, `127.0.0.1`, port, and path.

### App stays on the browser success page

The API exchanges the code and focuses the desktop window. Confirm `riftpilot://` registration and that the browser tab can close. Do not add the random loopback port to Google Console.

### Login fails or session expires immediately

Confirm `GET /health`, the Postgres/Redis services, and system time. Clear the app session and sign in again.

### Voice has no relay

Current voice is local-network WebRTC. TURN/SFU is not deployed; see `docs/TICKETS.md` RIFT-004.

## Uninstall

- macOS: quit RiftPilot and remove `/Applications/RiftPilot.app`; remove `~/Library/Application Support/@riftpilot/desktop` only if you want to clear local session/cache.
- Windows: uninstall from Apps & Features, or delete the portable executable. Remove the app data directory only if you want to clear local session/cache.

## League install repair loop

If Riot Client repeatedly reports `Repairing` and then `NeedsRepair`, check the filesystem containing `League of Legends.app`. Riot's patcher verifies file metadata and can loop indefinitely when the install lives on **ExFAT** or **NTFS**, especially an external USB volume. Install League on an **APFS** volume (the internal SSD or an APFS-formatted external drive), or use an APFS disk image. Repairing the ExFAT install repeatedly does not fix the loop.
