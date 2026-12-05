# Firebase

Project: `disco-lol`

Public Hosting URL: https://disco-lol.web.app

## What is deployed

Firebase Hosting serves the RiftPilot project/status page from `firebase-public/`.
It is a static surface: it explains the desktop preview and the current release.

The Fastify API, PostgreSQL, Redis, uploads, and realtime SSE are not hosted on
Firebase. The desktop client still points at its configured API origin.

## Deploy the static page

```bash
cd /Users/abd/riftpilot
npx firebase-tools deploy --only hosting --project disco-lol
```

`firebase.json` serves `firebase-public/` and keeps download-file caching headers
ready for a future public release.

## Not configured

- Firebase Functions
- Firestore
- Firebase Storage / download bucket
- Hosted API, PostgreSQL, Redis, or TURN

Do not publish the desktop installers until a public API origin is configured and
the installer default is changed away from `127.0.0.1`.
