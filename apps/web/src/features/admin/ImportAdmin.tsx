import type { ImportPreviewDto, ImportRowDto, ImportRowResult } from '@netstock/shared';
import {
  AlertCircle,
  CheckCircle2,
  CopyCheck,
  FileSpreadsheet,
  MinusCircle,
  PlusCircle,
  Upload,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { STATUS_STYLES } from '../../components/status-colors';
import { Badge, Button, Card, Field, Select, StatusBadge } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { cn, formatDate } from '../../lib/format';
import { useBranches, useBrands, useDeviceImport, type ImportOptions } from '../../lib/queries';

/** Rows drawn at once; the summary still counts every row. */
const SHOWN = 200;

/** Result tones reuse the badge look and the status palette (new = green, error = red…). */
const RESULTS: Record<ImportRowResult, { label: string; tone: string; icon: LucideIcon }> = {
  NEW: { label: 'Nuevos', tone: STATUS_STYLES.RECOVERED.badge, icon: PlusCircle },
  EXISTS: { label: 'Ya registrados', tone: 'border border-border text-text-muted', icon: CopyCheck },
  ERROR: { label: 'Con error', tone: STATUS_STYLES.DAMAGED.badge, icon: XCircle },
  SKIPPED: { label: 'Sin serial', tone: 'bg-warn/14 text-warn', icon: MinusCircle },
};
const ORDER: ImportRowResult[] = ['NEW', 'ERROR', 'EXISTS', 'SKIPPED'];

export function ImportAdmin() {
  const { user } = useAuth();
  const { data: branches } = useBranches();
  const { data: brands } = useBrands();
  const { preview, run } = useDeviceImport();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [branchId, setBranchId] = useState(user?.branchId ?? '');
  const [createModels, setCreateModels] = useState(false);
  const [pickedBrand, setPickedBrand] = useState('');
  // MikroTik by default: it is the brand whose models come one per sheet.
  const modelsBrandId =
    pickedBrand || (brands?.find((b) => b.name.toLowerCase() === 'mikrotik') ?? brands?.[0])?.id || '';
  const options = (next: Partial<ImportOptions> & { create?: boolean } = {}): ImportOptions | null => {
    const f = next.file ?? file;
    if (!f) return null;
    const create = next.create ?? createModels;
    return {
      file: f,
      branchId: next.branchId ?? branchId,
      createModelsBrandId: create ? (next.createModelsBrandId ?? modelsBrandId) : '',
    };
  };
  const [result, setResult] = useState<ImportPreviewDto | null>(null);
  const [imported, setImported] = useState<number | null>(null);
  const [filter, setFilter] = useState<ImportRowResult | 'ALL'>('ALL');

  const analyze = async (opts: ImportOptions | null) => {
    if (!opts) return;
    setImported(null);
    setFilter('ALL');
    try {
      const data = await preview.mutateAsync(opts);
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
    void analyze(options({ file: next }));
  };

  const changeBranch = (next: string) => {
    setBranchId(next);
    void analyze(options({ branchId: next }));
  };

  const toggleCreate = (next: boolean) => {
    setCreateModels(next);
    void analyze(options({ create: next }));
  };

  const changeModelsBrand = (next: string) => {
    setPickedBrand(next);
    void analyze(options({ createModelsBrandId: next }));
  };

  const confirm = async () => {
    if (!file || !result) return;
    const count = result.summary.NEW;
    const skipped = result.rows.length - count;
    const question =
      `Se van a registrar ${count} equipo(s).` +
      (result.newModels.length ? ` Se agregan ${result.newModels.length} modelo(s) al catálogo.` : '') +
      (skipped ? ` ${skipped} fila(s) ya registradas, sin serial o con error no se importan.` : '') +
      ' ¿Continuar?';
    if (!window.confirm(question)) return;
    const opts = options();
    if (!opts) return;
    try {
      const data = await run.mutateAsync(opts);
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
      <Card className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <FileSpreadsheet className="size-5 text-brand" aria-hidden /> Importar equipos desde Excel
        </h2>
        <p className="max-w-prose text-sm text-text-muted [&_b]:font-semibold [&_b]:text-text">
          Se reconocen las columnas <b>Fecha revisión</b>, <b>Sucursal</b>, <b>Numero Serie</b>, <b>MAC</b>,{' '}
          <b>PON S/N</b>, <b>Marca</b>, <b>Modelo</b>, <b>Estatus</b>, <b>Observaciones</b> y <b>Potencia</b>{' '}
          (y las del Excel que exporta NetStock). El modelo sale de la columna <b>Modelo</b> o del{' '}
          <b>nombre de la hoja</b>; una hoja llamada como fecha (2026-12-01) fecha sus filas. Las filas sin
          estatus quedan <b>En revisión</b>. Primero ves una vista previa: nada se guarda hasta que confirmas.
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
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text">
          <input
            type="checkbox"
            className="size-5 accent-brand"
            checked={createModels}
            onChange={(e) => toggleCreate(e.target.checked)}
          />
          Crear en el catálogo los modelos que falten
        </label>
        {createModels && (
          <Field label="Marca de los modelos nuevos" htmlFor="import-brand">
            <Select
              id="import-brand"
              value={modelsBrandId}
              onChange={(e) => changeModelsBrand(e.target.value)}
            >
              {brands?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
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
        <Card className="space-y-4">
          {imported !== null && (
            <p
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-success/40 bg-success/10 p-3 text-sm text-text"
              role="status"
            >
              <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
              <span>
                Se importaron <b>{imported}</b> equipo(s).
              </span>
              <Link
                to="/devices?source=IMPORT"
                className="font-semibold text-brand underline underline-offset-2 hover:text-brand-hover"
              >
                Ver los equipos importados
              </Link>
            </p>
          )}

          <ul className="space-y-1 text-sm">
            {result.sheets.map((s) => (
              <li key={s.name} className="text-text-muted">
                <span className="font-medium text-text">Hoja {s.name}:</span>{' '}
                {s.headerRow
                  ? `${s.rows} fila(s); columnas: ${Object.values(s.columns).join(', ')}`
                  : s.message}
              </li>
            ))}
          </ul>

          {result.newModels.length > 0 && (
            <p className="rounded-md border border-brand/30 bg-brand-soft p-3 text-sm text-text">
              {imported === null ? 'Se agregan' : 'Se agregaron'} {result.newModels.length} modelo(s) al
              catálogo: {result.newModels.join(', ')}
            </p>
          )}

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar filas">
            <FilterChip active={filter === 'ALL'} onClick={() => setFilter('ALL')}>
              Todas ({result.rows.length})
            </FilterChip>
            {ORDER.map((r) => (
              <FilterChip
                key={r}
                active={filter === r}
                tone={RESULTS[r].tone}
                icon={RESULTS[r].icon}
                onClick={() => setFilter(r)}
              >
                {RESULTS[r].label} ({result.summary[r]})
              </FilterChip>
            ))}
          </div>

          {rows.length === 0 ? (
            <p className="rounded-md border border-dashed border-border py-6 text-center text-sm text-text-muted">
              Sin filas en este filtro
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {rows.slice(0, SHOWN).map((r) => (
                <ImportRow key={`${r.sheet}:${r.row}`} row={r} />
              ))}
            </ul>
          )}
          {rows.length > SHOWN && (
            <p className="text-center text-xs text-text-subtle">
              Mostrando {SHOWN} de {rows.length} filas
            </p>
          )}

          {imported === null && (
            <Button
              size="lg"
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
  tone = 'border border-border text-text',
  icon: Icon,
  onClick,
  children,
}: {
  active: boolean;
  tone?: string;
  icon?: LucideIcon;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 items-center gap-1.5 rounded-sm px-3 text-sm font-semibold whitespace-nowrap transition-colors',
        tone,
        active ? 'outline-2 outline-offset-2 outline-brand' : 'hover:brightness-125',
      )}
    >
      {Icon && <Icon className="size-4" aria-hidden />}
      {children}
    </button>
  );
}

function ImportRow({ row }: { row: ImportRowDto }) {
  const tone = RESULTS[row.result];
  return (
    <li className="space-y-1 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={tone.tone} icon={tone.icon}>
          {tone.label}
        </Badge>
        <span className="serial font-semibold text-text">{row.serial ?? '—'}</span>
        {row.status && <StatusBadge status={row.status} />}
        <span className="ml-auto text-xs text-text-subtle">
          Hoja {row.sheet} · fila {row.row}
        </span>
      </div>
      <p className="text-xs text-text-muted">
        {[row.model, row.branch, row.date ? formatDate(row.date) : 'Fecha: al importar']
          .filter(Boolean)
          .join(' · ')}
      </p>
      {row.message && (
        <p
          className={cn(
            'flex items-start gap-1.5 text-xs',
            row.result === 'ERROR' ? 'text-danger' : 'text-text-muted',
          )}
        >
          {row.result === 'ERROR' && <AlertCircle className="size-3.5 shrink-0" aria-hidden />}
          {row.message}
        </p>
      )}
    </li>
  );
}
