import type { ImportPreviewDto, ImportRowDto, ImportRowResult } from '@netstock/shared';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Button, Card, Field, Select, StatusBadge } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { cn, formatDate } from '../../lib/format';
import { useBranches, useDeviceImport } from '../../lib/queries';

/** Rows drawn at once; the summary still counts every row. */
const SHOWN = 200;

const RESULTS: Record<ImportRowResult, { label: string; className: string }> = {
  NEW: { label: 'Nuevos', className: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30' },
  EXISTS: { label: 'Ya registrados', className: 'bg-slate-500/20 text-slate-300 ring-slate-500/30' },
  ERROR: { label: 'Con error', className: 'bg-red-500/15 text-red-300 ring-red-500/30' },
  SKIPPED: { label: 'Sin serial', className: 'bg-amber-500/15 text-amber-300 ring-amber-500/30' },
};
const ORDER: ImportRowResult[] = ['NEW', 'ERROR', 'EXISTS', 'SKIPPED'];

export function ImportAdmin() {
  const { user } = useAuth();
  const { data: branches } = useBranches();
  const { preview, run } = useDeviceImport();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [branchId, setBranchId] = useState(user?.branchId ?? '');
  const [result, setResult] = useState<ImportPreviewDto | null>(null);
  const [imported, setImported] = useState<number | null>(null);
  const [filter, setFilter] = useState<ImportRowResult | 'ALL'>('ALL');

  const analyze = async (next: File, nextBranch: string) => {
    setImported(null);
    setFilter('ALL');
    try {
      const data = await preview.mutateAsync({ file: next, branchId: nextBranch });
      setResult(data);
      if (data.summary.ERROR) setFilter('ERROR');
    } catch (err) {
      setResult(null);
      toast.error(err instanceof ApiError ? err.message : 'No se pudo leer el archivo');
    }
  };

  const pick = (next: File | undefined) => {
    if (!next) return;
    setFile(next);
    void analyze(next, branchId);
  };

  const changeBranch = (next: string) => {
    setBranchId(next);
    if (file) void analyze(file, next);
  };

  const confirm = async () => {
    if (!file || !result) return;
    const count = result.summary.NEW;
    const skipped = result.rows.length - count;
    const question =
      `Se van a registrar ${count} equipo(s).` +
      (skipped ? ` ${skipped} fila(s) ya registradas, sin serial o con error no se importan.` : '') +
      ' ¿Continuar?';
    if (!window.confirm(question)) return;
    try {
      const data = await run.mutateAsync({ file, branchId });
      setResult(data);
      setImported(data.created);
      setFilter('ALL');
      toast.success(`${data.created} equipo(s) importado(s)`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo importar');
    }
  };

  const rows = result ? result.rows.filter((r) => filter === 'ALL' || r.result === filter) : [];

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <FileSpreadsheet className="size-5 text-emerald-300" aria-hidden /> Importar equipos desde Excel
        </h2>
        <p className="text-sm text-slate-400">
          Se reconocen las columnas <b>Fecha revisión</b>, <b>Sucursal Origen</b>, <b>Numero Serie</b>,{' '}
          <b>Estatus Inicial</b>, <b>Estatus Final</b> y <b>Observaciones</b> (y las del Excel que exporta
          NetStock). El modelo sale de la columna <b>Modelo</b> o del <b>nombre de la hoja</b>; si no está en
          el catálogo, agrégalo (o como alias) en Catálogo. Primero ves una vista previa: nada se guarda hasta
          que confirmas.
        </p>
        <Field label="Sucursal para las filas que no indican una" htmlFor="import-branch">
          <Select id="import-branch" value={branchId} onChange={(e) => changeBranch(e.target.value)}>
            {branches
              ?.filter((b) => b.active)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </Select>
        </Field>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <Button
          variant="secondary"
          block
          loading={preview.isPending}
          onClick={() => inputRef.current?.click()}
        >
          <Upload className="size-4" aria-hidden />{' '}
          {file ? `Cambiar archivo (${file.name})` : 'Elegir archivo .xlsx'}
        </Button>
      </Card>

      {result && (
        <Card className="space-y-3">
          {imported !== null && (
            <p className="rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-200" role="status">
              Se importaron <b>{imported}</b> equipo(s).{' '}
              <Link to="/devices?source=IMPORT" className="underline">
                Ver los equipos importados
              </Link>
            </p>
          )}

          <ul className="space-y-1 text-sm">
            {result.sheets.map((s) => (
              <li key={s.name} className="text-slate-400">
                <span className="font-medium text-slate-200">Hoja {s.name}:</span>{' '}
                {s.headerRow
                  ? `${s.rows} fila(s); columnas: ${Object.values(s.columns).join(', ')}`
                  : s.message}
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar filas">
            <FilterChip active={filter === 'ALL'} onClick={() => setFilter('ALL')}>
              Todas ({result.rows.length})
            </FilterChip>
            {ORDER.map((r) => (
              <FilterChip
                key={r}
                active={filter === r}
                className={RESULTS[r].className}
                onClick={() => setFilter(r)}
              >
                {RESULTS[r].label} ({result.summary[r]})
              </FilterChip>
            ))}
          </div>

          {rows.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500">Sin filas en este filtro</p>
          ) : (
            <ul className="divide-y divide-slate-800">
              {rows.slice(0, SHOWN).map((r) => (
                <ImportRow key={`${r.sheet}:${r.row}`} row={r} />
              ))}
            </ul>
          )}
          {rows.length > SHOWN && (
            <p className="text-center text-xs text-slate-500">
              Mostrando {SHOWN} de {rows.length} filas
            </p>
          )}

          {imported === null && (
            <Button
              block
              loading={run.isPending}
              disabled={!result.summary.NEW}
              onClick={() => void confirm()}
            >
              Importar {result.summary.NEW} equipo(s)
            </Button>
          )}
        </Card>
      )}
    </div>
  );
}

function FilterChip({
  active,
  className,
  onClick,
  children,
}: {
  active: boolean;
  className?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'rounded-full px-2.5 py-1 text-xs font-semibold ring-1 transition',
        className ?? 'bg-slate-800 text-slate-200 ring-slate-700',
        active ? 'outline-2 outline-offset-1 outline-brand-400' : 'opacity-70 hover:opacity-100',
      )}
    >
      {children}
    </button>
  );
}

function ImportRow({ row }: { row: ImportRowDto }) {
  const tone = RESULTS[row.result];
  return (
    <li className="space-y-1 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', tone.className)}>
          {tone.label}
        </span>
        <span className="font-mono text-slate-100">{row.serial ?? '—'}</span>
        {row.status && <StatusBadge status={row.status} />}
        <span className="ml-auto text-xs text-slate-500">
          Hoja {row.sheet} · fila {row.row}
        </span>
      </div>
      <p className="text-xs text-slate-400">
        {[row.model, row.branch, row.date ? formatDate(row.date) : 'Fecha: al importar']
          .filter(Boolean)
          .join(' · ')}
      </p>
      {row.message && (
        <p className={cn('text-xs', row.result === 'ERROR' ? 'text-red-300' : 'text-slate-400')}>
          {row.message}
        </p>
      )}
    </li>
  );
}
