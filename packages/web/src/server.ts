// Deploy entrypoint: the platform's release pipeline bundles
// packages/web/src/server.ts as the production server. It now boots the hardened
// server (security headers, safe static serving, body limits) instead of the
// template's __server.ts, which is left untouched.
import "./secure-server";
