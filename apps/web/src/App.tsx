import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, RouterProvider, useLocation } from 'react-router';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import { AdminPage } from './features/admin/AdminPage';
import { LoginPage } from './features/auth/LoginPage';
import { DeviceDetailPage } from './features/devices/DeviceDetailPage';
import { DevicesListPage } from './features/devices/DevicesListPage';
import { EditDevicePage } from './features/devices/EditDevicePage';
import { NewDevicePage } from './features/devices/NewDevicePage';
import { ScanPage } from './features/scan/ScanPage';
import { useAuth } from './lib/auth';

// Recharts is only needed by admins on the dashboard: keep it out of the technicians' bundle.
const DashboardPage = lazy(() =>
  import('./features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);

function RequireAuth({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const { user, loading, canSeeAdmin } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner label="Restaurando sesión…" hint />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (admin && !canSeeAdmin) return <Navigate to="/" replace />;
  return children;
}

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: (
      <RequireAuth>
        <Layout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <ScanPage /> },
      { path: 'devices', element: <DevicesListPage /> },
      { path: 'devices/new', element: <NewDevicePage /> },
      { path: 'devices/:id', element: <DeviceDetailPage /> },
      { path: 'devices/:id/edit', element: <EditDevicePage /> },
      {
        path: 'dashboard',
        element: (
          <RequireAuth admin>
            <Suspense fallback={<Spinner />}>
              <DashboardPage />
            </Suspense>
          </RequireAuth>
        ),
      },
      {
        path: 'admin',
        element: (
          <RequireAuth admin>
            <AdminPage />
          </RequireAuth>
        ),
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
