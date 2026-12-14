import { ROLE_LABELS } from '@netstock/shared';
import { LayoutDashboard, List, LogOut, ScanLine, Settings } from 'lucide-react';
import { NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { useAuth } from '../lib/auth';
import { cn } from '../lib/format';

export function Layout() {
  const { user, canSeeAdmin, readOnly, logout } = useAuth();
  // The dashboard is meant for a PC screen: it gets the full width, the rest stays phone-sized.
  const wide = useLocation().pathname.startsWith('/dashboard');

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
      <header className="pt-safe sticky top-0 z-20 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div
          className={cn(
            'mx-auto flex h-14 items-center justify-between px-4',
            wide ? 'max-w-6xl' : 'max-w-3xl',
          )}
        >
          <NavLink to="/" className="flex items-center gap-2 font-bold tracking-tight">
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
                    'rounded-lg px-3 py-1.5 text-sm font-medium',
                    isActive ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white',
                  )
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <div className="text-right text-xs leading-tight">
              <p className="font-medium text-slate-200">{user?.name}</p>
              <p className="text-slate-500">{user && ROLE_LABELS[user.role]}</p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <LogOut className="size-5" />
            </button>
          </div>
        </div>
      </header>

      {readOnly && (
        <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs text-amber-200">
          Cuenta demo de solo lectura: puedes explorar todo, pero no se guardan cambios.
        </div>
      )}
      <ScrollRestoration />
      <main
        className={cn(
          'mx-auto w-full flex-1 px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pb-8',
          wide ? 'max-w-6xl' : 'max-w-3xl',
        )}
      >
        <Outlet />
      </main>

      {/* Bottom tab bar on phones */}
      <nav
        className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-slate-800 bg-slate-950/95 backdrop-blur sm:hidden"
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
                  'flex flex-1 flex-col items-center gap-0.5 pt-2 text-xs font-medium',
                  isActive ? 'text-brand-400' : 'text-slate-500',
                )
              }
            >
              <Icon className="size-6" aria-hidden />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
