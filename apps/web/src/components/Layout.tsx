import { ROLE_LABELS } from '@netstock/shared';
import { LayoutDashboard, List, LogOut, ScanLine, Settings } from 'lucide-react';
import { NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { useAuth } from '../lib/auth';
import { cn } from '../lib/format';

export function Layout() {
  const { user, canSeeAdmin, readOnly, logout } = useAuth();
  // The dashboard is meant for a PC screen and admin lists line up in columns there; the rest stays
  // phone-sized.
  const { pathname } = useLocation();
  const width = pathname.startsWith('/dashboard')
    ? 'max-w-6xl'
    : pathname.startsWith('/admin')
      ? 'max-w-5xl'
      : 'max-w-3xl';

  const nav = [
    { to: '/', label: 'Escanear', icon: ScanLine, end: true },
    { to: '/devices', label: 'Equipos', icon: List, end: false },
    ...(canSeeAdmin
      ? [
          { to: '/dashboard', label: 'Panel', icon: LayoutDashboard, end: false },
          { to: '/admin', label: 'Admin', icon: Settings, end: false },
        ]
      : []),
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="pt-safe sticky top-0 z-20 border-b border-border bg-bg/90 backdrop-blur">
        <div
          className={cn('mx-auto flex h-14 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8', width)}
        >
          <NavLink
            to="/"
            className="-ml-1 flex min-h-11 items-center gap-2 rounded-md px-1 text-lg font-bold tracking-tight text-text"
          >
            <img src="/favicon.svg" alt="" className="size-7" /> NetStock
          </NavLink>
          <nav className="hidden items-center gap-1 sm:flex" aria-label="Principal">
            {nav.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'inline-flex min-h-10 items-center rounded-md px-3 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-brand-soft text-brand'
                      : 'text-text-muted hover:bg-surface-2 hover:text-text',
                  )
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="flex min-w-0 items-center gap-1">
            <div className="min-w-0 text-right text-xs leading-tight">
              <p className="truncate font-medium text-text">{user?.name}</p>
              <p className="truncate text-text-subtle">{user && ROLE_LABELS[user.role]}</p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <LogOut className="size-5" />
            </button>
          </div>
        </div>
      </header>

      {readOnly && (
        <div className="border-b border-warn/30 bg-warn/10 px-4 py-2 text-center text-sm text-warn">
          Cuenta demo de solo lectura: puedes explorar todo, pero no se guardan cambios.
        </div>
      )}
      <ScrollRestoration />
      <main
        className={cn(
          'mx-auto w-full flex-1 px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 sm:pb-10 lg:px-8',
          width,
        )}
      >
        <Outlet />
      </main>

      {/* Bottom tab bar on phones */}
      <nav
        className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/95 backdrop-blur sm:hidden"
        aria-label="Principal"
      >
        <div className="flex">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'group relative flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors focus-visible:-outline-offset-2',
                  isActive ? 'text-brand' : 'text-text-subtle hover:text-text',
                )
              }
            >
              {/* Active tab: 3 px bar on top and a soft brand pill behind the icon (NavLink sets aria-current). */}
              <span
                className="absolute inset-x-4 top-0 h-[3px] rounded-b-sm bg-transparent group-aria-[current=page]:bg-brand"
                aria-hidden
              />
              <span className="flex h-7 w-14 items-center justify-center rounded-md group-aria-[current=page]:bg-brand-soft">
                <Icon className="size-6" aria-hidden />
              </span>
              <span className="max-w-full truncate px-1">{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
