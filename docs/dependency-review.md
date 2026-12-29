# Dependency review before deployment

Reviewed on December 28, 2026 (Pacific time).

- Backend: updated `undici` to 7.30.5 and refreshed compatible dependencies. No
  high or critical findings remain. One moderate finding remains in `glob` and
  `minimatch`, used by `@fastify/static`; no visitor input reaches either.
- Frontend: removed React Router, which only redirected `/search` to `/`. The
  packages shipped to the browser have no known findings.
- Remaining frontend findings, one of them critical, are in Vite 5 and its
  esbuild version. They affect the development server, not the built app. Until
  Vite is upgraded, do not run it with `--host`, and stop it when not in use.

This is an advisory scan, not a guarantee that the application is free of
vulnerabilities. Do not blindly run `npm audit fix --force`: the proposed fixes
cross major versions.

Recheck with `npm --prefix backend audit` and `npm --prefix frontend audit`.
