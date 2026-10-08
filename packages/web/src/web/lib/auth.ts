import { createAuthClient } from "better-auth/react";

const TOKEN_KEY = "alerhand.auth-token";

export function getAuthToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

function setAuthToken(token: string) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* localStorage bloqueado (iframe) — a sessão segue via cookie */
  }
}

/**
 * Auth só para a equipe (e-mail e senha). Guardamos o bearer token para que o
 * login também funcione dentro do preview em iframe, onde cookies podem ser bloqueados.
 */
export const authClient = createAuthClient({
  baseURL: window.location.origin,
  basePath: "/api/auth",
  fetchOptions: {
    auth: { type: "Bearer", token: () => getAuthToken() },
    onSuccess: (ctx) => {
      const token = ctx.response.headers.get("set-auth-token");
      if (token) setAuthToken(token);
    },
  },
});

export async function signOut() {
  await authClient.signOut().catch(() => null);
  setAuthToken("");
}
