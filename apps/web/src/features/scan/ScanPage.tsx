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
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-semibold">
            <ScanLine className="size-4 text-brand-400" aria-hidden /> Códigos leídos
            <span className="rounded-full bg-slate-800 px-2 text-xs text-slate-400">{codes.length}</span>
          </h2>
          {codes.length > 0 && (
            <Button variant="ghost" className="min-h-9 px-2 text-sm" onClick={reset}>
              <RotateCcw className="size-4" aria-hidden /> Limpiar
            </Button>
          )}
        </div>

        {codes.length === 0 ? (
          <p className="text-sm text-slate-400">
            Aún no hay códigos. Acerca la etiqueta a la cámara; las ONU suelen traer S/N, MAC y GPON SN.
          </p>
        ) : (
          <ul className="space-y-2">
            {codes.map((code, i) => (
              <li key={code.value} className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg bg-slate-950 px-2.5 py-2 font-mono text-sm">
                  {code.value}
                </code>
                <Select
                  aria-label={`Tipo del código ${code.value}`}
                  className="w-40 shrink-0 py-2 text-sm"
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
                <button
                  type="button"
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
                  aria-label={`Quitar ${code.value}`}
                  onClick={() => setCodes((prev) => prev.filter((_, j) => j !== i))}
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <Button block disabled={!prefill} loading={busy} onClick={() => prefill && proceed(prefill)}>
          {prefill ? `Continuar con ${prefill.serial}` : 'Falta el S/N'}
        </Button>
      </Card>

      {/* Reading a label with AI spends provider quota: not offered to the read-only demo account. */}
      {!readOnly && <AiLabelReader disabled={busy} onBusyChange={setAiBusy} onRead={proceed} />}

      <Card>
        <form onSubmit={submitManual} className="space-y-2">
          <label
            htmlFor="manual-serial"
            className="flex items-center gap-2 text-sm font-medium text-slate-300"
          >
            <Keyboard className="size-4" aria-hidden /> ¿La etiqueta no tiene código o no se lee? Escribe el
            S/N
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
              className="font-mono uppercase"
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
