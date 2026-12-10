import { useState } from 'react';
import { PageHeader } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { cn } from '../../lib/format';
import { AgentKeysAdmin } from './AgentKeysAdmin';
import { BranchesAdmin } from './BranchesAdmin';
import { CatalogAdmin } from './CatalogAdmin';
import { ImportAdmin } from './ImportAdmin';
import { LhgCaptureAdmin } from './LhgCaptureAdmin';
import { UsersAdmin } from './UsersAdmin';

const TABS = [
  { id: 'users', label: 'Usuarios', Component: UsersAdmin },
  { id: 'catalog', label: 'Catálogo', Component: CatalogAdmin },
  { id: 'branches', label: 'Sucursales', Component: BranchesAdmin },
  { id: 'agents', label: 'Agentes', Component: AgentKeysAdmin },
  { id: 'import', label: 'Importar', Component: ImportAdmin, writes: true },
  { id: 'lhg', label: 'Captura LHG', Component: LhgCaptureAdmin },
] as const;

export function AdminPage() {
  const { readOnly } = useAuth();
  // The read-only account sees every admin screen except the import, which only writes.
  const tabs = TABS.filter((t) => !readOnly || !('writes' in t));
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('users');
  const Active = tabs.find((t) => t.id === tab)!.Component;

  return (
    <div>
      <PageHeader title="Administración" />
      <div
        role="tablist"
        className={cn(
          'mb-4 grid gap-1 rounded-xl bg-slate-900 p-1',
          tabs.length > 5
            ? 'grid-cols-3 sm:grid-cols-6'
            : tabs.length > 4
              ? 'grid-cols-3 sm:grid-cols-5'
              : 'grid-cols-4',
        )}
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'rounded-lg py-2 text-sm font-medium transition',
              tab === t.id ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <Active />
    </div>
  );
}
