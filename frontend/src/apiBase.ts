const configuredApiBase = import.meta.env.VITE_API_BASE?.trim();

// Keep the API host aligned with the host used to open the Vite app. Cookies
// are host-scoped, so localhost and 127.0.0.1 must not be mixed in dev.
export const API_BASE = configuredApiBase || (import.meta.env.DEV
  ? `${window.location.protocol}//${window.location.hostname}:3000`
  : "");
