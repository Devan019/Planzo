# Hybrid Testing Architecture

This project uses a hybrid Vitest testing layout across `src/` and `tests/`:

- **Unit tests (`src/**/*.{test,spec}.{ts,tsx}`)**: Co-located beside source files (for example, `src/lib/env.ts` -> `src/lib/env.test.ts`).
- **Integration tests (`tests/integration/<module>/*.{test,spec}.{ts,tsx}`)**: Organized by module (for example, `tests/integration/health/`, `tests/integration/auth/`).
- **E2E tests (`tests/e2e/<feature>/*.{test,spec}.{ts,tsx}`)**: Organized by feature (for example, `tests/e2e/health/`, `tests/e2e/auth/`).

## Commands

- `npm run test` — Run all unit, integration, and E2E tests.
- `npm run test -- src/lib/db` — Run tests inside a specific directory.
- `npm run test -- src/lib/db/mongoose.test.ts` — Run a single test file.
- `npm run test:unit` — Run co-located unit tests in `src/`.
- `npm run test:integration` — Run integration tests in `tests/integration/`.
- `npm run test:e2e` — Run E2E tests in `tests/e2e/`.
- `npm run test:watch` — Run Vitest in watch mode.
- `npm run test:coverage` — Generate V8 coverage reports in `coverage/`.
