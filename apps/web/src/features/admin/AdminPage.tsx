import { useState } from 'react';
import { PageHeader } from '../../components/ui';
import { cn } from '../../lib/format';
import { AgentKeysAdmin } from './AgentKeysAdmin';
import { BranchesAdmin } from './BranchesAdmin';
import { CatalogAdmin } from './CatalogAdmin';
import { UsersAdmin } from './UsersAdmin';

const TABS = [
  { id: 'users', label: 'Usuarios', Component: UsersAdmin },
  { id: 'catalog', label: 'Catálogo', Component: CatalogAdmin },
  { id: 'branches', label: 'Sucursales', Component: BranchesAdmin },
  { id: 'agents', label: 'Agentes', Component: AgentKeysAdmin },
] as const;

export function AdminPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('users');
  const Active = TABS.find((t) => t.id === tab)!.Component;

  return (
    <div>
      <PageHeader title="Administración" />
      <div role="tablist" className="mb-4 grid grid-cols-4 gap-1 rounded-xl bg-slate-900 p-1">
        {TABS.map((t) => (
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
