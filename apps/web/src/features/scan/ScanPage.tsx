import { normalizeSerial } from '@netstock/shared';
import { Keyboard, RotateCcw, ScanLine, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button, Card, Input, PageHeader, Select } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { lookupDevice } from '../../lib/queries';
import {
  assignRole,
  ROLE_OPTIONS,
  suggestRole,
  toPrefill,
  type DevicePrefill,
  type ScannedCode,
} from './assign';
import { AiLabelReader } from './AiLabelReader';
import { useAuth } from '../../lib/auth';
import { BarcodeScanner } from './BarcodeScanner';

export function ScanPage() {
  const navigate = useNavigate();
  const { readOnly } = useAuth();
  const [codes, setCodes] = useState<ScannedCode[]>([]);
  const [resetKey, setResetKey] = useState(0);
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);

  const addCode = (value: string) =>
    setCodes((prev) =>
      prev.some((c) => c.value === value) ? prev : [...prev, { value, role: suggestRole(value, prev) }],
    );

  const reset = () => {
    setCodes([]);
    setResetKey((k) => k + 1);
  };

  /** Duplicate check first: a known serial opens its record and history instead of a new form. */
  const proceed = async (prefill: DevicePrefill) => {
    // The AI may not find a serial at all: go straight to the form so the technician types it.
    if (prefill.serial.length < 3) {
      navigate('/devices/new', { state: { prefill } });
      return;
    }
    setBusy(true);
    try {
      const existing = await lookupDevice(prefill.serial);
      toast.info(`El serial ${existing.serial} ya está registrado`, {
        description: 'Mostrando su historial',
      });
      navigate(`/devices/${existing.id}`, { state: { fromScan: true, source: prefill.source } });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        navigate('/devices/new', { state: { prefill } });
      } else {
        toast.error(err instanceof ApiError ? err.message : 'No se pudo verificar el serial');
      }
    } finally {
      setBusy(false);
    }
  };

  const prefill = toPrefill(codes);

  const submitManual = (e: FormEvent) => {
    e.preventDefault();
    const serial = normalizeSerial(manual);
    if (serial.length < 3) return toast.error('Escribe un serial válido');
    void proceed({ serial, source: 'MANUAL' });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Escanear etiqueta"
        subtitle="Lee todos los códigos de la etiqueta y confirma cuál es cada uno"
      />

      <BarcodeScanner onCode={addCode} resetKey={resetKey} paused={busy || aiBusy} />

      <Card className="space-y-3">
        <div className="flex min-h-11 items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <ScanLine className="size-5 text-brand" aria-hidden /> Códigos leídos
            <span className="rounded-sm bg-surface-3 px-2 py-0.5 text-xs font-semibold text-text-muted tabular-nums">
              {codes.length}
            </span>
          </h2>
          {codes.length > 0 && (
            <Button variant="ghost" className="text-sm" onClick={reset}>
              <RotateCcw className="size-4" aria-hidden /> Limpiar
            </Button>
          )}
        </div>

        {codes.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-3 py-4 text-sm text-text-muted">
            Aún no hay códigos. Acerca la etiqueta a la cámara; las ONU suelen traer S/N, MAC y GPON SN.
          </p>
        ) : (
          <ul className="space-y-2">
            {codes.map((code, i) => (
              <li
                key={code.value}
                className="flex flex-col gap-2 rounded-md bg-surface-2 p-2 min-[400px]:flex-row min-[400px]:items-center"
              >
                <code className="serial block min-w-0 px-1.5 text-base font-semibold break-all text-text min-[400px]:flex-1 min-[400px]:truncate min-[400px]:break-normal">
                  {code.value}
                </code>
                <div className="flex items-center gap-2">
                  <Select
                    aria-label={`Tipo del código ${code.value}`}
                    className="flex-1 min-[400px]:w-44 min-[400px]:flex-none"
                    value={code.role}
                    onChange={(e) =>
                      setCodes((prev) => assignRole(prev, i, e.target.value as ScannedCode['role']))
                    }
                  >
                    {ROLE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Quitar ${code.value}`}
                    onClick={() => setCodes((prev) => prev.filter((_, j) => j !== i))}
                  >
                    <X className="size-5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <Button
          size="lg"
          block
          disabled={!prefill}
          loading={busy}
          onClick={() => prefill && proceed(prefill)}
        >
          <span className="truncate">{prefill ? `Continuar con ${prefill.serial}` : 'Falta el S/N'}</span>
        </Button>
      </Card>

      {/* Reading a label with AI spends provider quota: not offered to the read-only demo account. */}
      {!readOnly && <AiLabelReader disabled={busy} onBusyChange={setAiBusy} onRead={proceed} />}

      <Card>
        <form onSubmit={submitManual} className="space-y-2">
          <label
            htmlFor="manual-serial"
            className="flex items-start gap-2 text-sm font-medium text-text-muted"
          >
            <Keyboard className="mt-0.5 size-4 shrink-0" aria-hidden /> ¿La etiqueta no tiene código o no se
            lee? Escribe el S/N
          </label>
          <div className="flex gap-2">
            <Input
              id="manual-serial"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="Ej. HCE08A1B2C3D"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              className="serial uppercase"
            />
            <Button type="submit" variant="secondary" loading={busy}>
              Buscar
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
