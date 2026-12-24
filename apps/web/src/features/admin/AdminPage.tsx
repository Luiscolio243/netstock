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
      {/* One scrollable row of tabs on phones instead of a 3 × 2 grid. */}
      <div
        role="tablist"
        className="-mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] sm:mx-0 sm:mb-6 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'relative inline-flex min-h-11 shrink-0 items-center rounded-t-md px-4 text-sm font-medium whitespace-nowrap transition-colors focus-visible:-outline-offset-2',
              'after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full',
              tab === t.id
                ? 'text-brand after:bg-brand'
                : 'text-text-muted after:bg-transparent hover:bg-surface-2 hover:text-text',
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
