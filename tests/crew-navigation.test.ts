// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, Link } from 'react-router';
import { PortalLayout } from '../apps/web/src/pages/Portal';
import { useCrewLocation } from '../apps/web/src/components/CrewLocationProvider';
const mocks = vi.hoisted(() => ({
  stop: vi.fn(),
  watch: vi.fn(),
  api: vi.fn(),
  user: {
    id: 'crew-test',
    name: 'Test crew',
    email: 'crew@example.test',
    emailVerified: true,
    role: 'AMBULANCE',
    isAnonymous: false,
  },
  setUser: vi.fn(),
}));
vi.mock('../apps/web/src/lib/session', () => ({
  useSession: () => ({ user: mocks.user, setUser: mocks.setUser }),
}));
vi.mock('../apps/web/src/lib/crew-location', () => ({
  watchCrewLocation: (...args: unknown[]) => {
    mocks.watch(...args);
    return mocks.stop;
  },
}));
vi.mock('../apps/web/src/lib/location', () => ({ locationAvailable: vi.fn() }));
vi.mock('../apps/web/src/lib/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  api: mocks.api,
}));
// Offline storage is independently integration-tested; keep this regression focused on the real portal route/provider lifetime.
vi.mock('../apps/web/src/components/OfflineStatus', () => ({
  OfflineStatus: () => null,
}));
let cleanup: (() => void) | undefined;
afterEach(async () => {
  if (cleanup) await act(cleanup);
  cleanup = undefined;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function Overview() {
  const location = useCrewLocation();
  return h('button', { onClick: location.start }, 'Start test GPS');
}
it('keeps GPS active across actual portal child routes and stops it when the workspace unmounts', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  mocks.api.mockImplementation(async (path: string) =>
    path.startsWith('/portals/')
      ? { role: 'AMBULANCE', user: mocks.user, capabilities: [] }
      : {},
  );
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  cleanup = () => {
    root.unmount();
    container.remove();
  };
  await act(async () =>
    root.render(
      h(
        MemoryRouter,
        { initialEntries: ['/ambulance'] },
        h(
          Routes,
          null,
          h(
            Route,
            { path: '/:workspace', element: h(PortalLayout) },
            h(Route, { index: true, element: h(Overview) }),
            h(Route, {
              path: 'consultations',
              element: h(Link, { to: '/outside' }, 'Leave workspace'),
            }),
          ),
          h(Route, {
            path: '/outside',
            element: h('p', null, 'Outside workspace'),
          }),
        ),
      ),
    ),
  );
  const start = Array.from(container.querySelectorAll('button')).find(
    (e) => e.textContent === 'Start test GPS',
  )!;
  await act(async () => start.click());
  expect(mocks.watch).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain('Crew location sharing is active');
  const consultation = Array.from(container.querySelectorAll('a')).find(
    (e) => e.getAttribute('href') === '/ambulance/consultations',
  )!;
  await act(async () => consultation.click());
  expect(container.textContent).toContain('Leave workspace');
  expect(container.textContent).toContain('Crew location sharing is active');
  expect(mocks.stop).not.toHaveBeenCalled();
  await act(async () =>
    Array.from(container.querySelectorAll('a'))
      .find((e) => e.textContent === 'Leave workspace')!
      .click(),
  );
  expect(mocks.stop).toHaveBeenCalledTimes(1);
  expect(mocks.api).toHaveBeenCalledWith(
    '/telemetry/stop',
    expect.objectContaining({ method: 'POST' }),
  );
});
