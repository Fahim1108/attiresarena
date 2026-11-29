import { beforeEach, vi } from 'vitest';
import { invalidateAllCachedLoaders } from '../src/lib/cached-loader';
// Next.js enforces server-only module boundaries in the production build.
vi.mock('server-only', () => ({}));
// Cross-request TTL caches (src/lib/cached-loader) are module-level by
// design, so without this a test that stubs fetch would read the
// previous test's cached value. React cache() does not leak across tests
// here, so the TTL layer must not either: reset it before every test.
beforeEach(() => {
  invalidateAllCachedLoaders();
});
