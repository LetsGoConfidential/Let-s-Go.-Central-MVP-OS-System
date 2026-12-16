const base = "https://workspace.invalid";

export function safeAuthDestination(value) {
  if (typeof value !== "string" || !value.startsWith("/") || /[\\\u0000-\u001f\u007f]/.test(value)) return "/workspace";
  try {
    const url = new URL(value, base);
    const allowed = url.pathname === "/auth/reset-password" || /^\/workspace(?:\/|$)/.test(url.pathname);
    if (url.origin !== base || !allowed) return "/workspace";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/workspace";
  }
}
