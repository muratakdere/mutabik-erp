import 'server-only';

// The API accepts this origin for its cookie-backed refresh and logout endpoints.
export function getUpstreamOrigin(): string {
  return (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',')[0]
    .trim();
}
