import {
  Camera,
  Crosshair,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Play,
  TriangleAlert,
  Wrench,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button, Card, Field, Input } from '../../components/ui';
import { cn } from '../../lib/format';
import {
  buildRegisterReg,
  buildUnregisterReg,
  DEFAULT_LHG_FOLDER,
  lhgUrl,
  normalizeLhgFolder,
  regFileBlob,
  type LhgAction,
} from './lhg-launcher';

const FOLDER_KEY = 'netstock.lhgFolder';

/** Only Windows can run the capture program; phones and other systems just read the steps. */
const isWindows = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);

function downloadReg(name: string, contents: string) {
  const url = URL.createObjectURL(regFileBlob(contents));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A link styled as a button that opens one of the registered netstock-lhg-* schemes. */
function LaunchButton({
  action,
  icon: Icon,
  children,
  primary,
}: {
  action: LhgAction;
  icon: typeof Play;
  children: ReactNode;
  primary?: boolean;
}) {
  const base =
    'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition';
  if (!isWindows)
    return (
      <span className={cn(base, 'cursor-not-allowed border border-slate-800 text-slate-600')} aria-disabled>
        <Icon className="size-4" aria-hidden /> {children}
      </span>
    );
  return (
    <a
      href={lhgUrl(action)}
      className={cn(
        base,
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400',
        primary
          ? 'bg-brand-500 text-slate-950 hover:bg-brand-400'
          : 'border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700',
      )}
    >
      <Icon className="size-4" aria-hidden /> {children}
    </a>
  );
}

function Steps({ children }: { children: ReactNode }) {
  return (
    <ol className="list-decimal space-y-2.5 pl-5 text-sm text-slate-300 marker:text-slate-500">{children}</ol>
  );
}

function Section({ icon: Icon, title, children }: { icon: typeof Play; title: string; children: ReactNode }) {
  return (
    <Card className="space-y-3">
      <h2 className="flex items-center gap-2 font-semibold">
        <Icon className="size-4 text-brand-400" aria-hidden /> {title}
      </h2>
      {children}
    </Card>
  );
}

const Code = ({ children }: { children: ReactNode }) => (
  <span className="rounded bg-slate-950 px-1 font-mono text-xs text-slate-200">{children}</span>
);

/**
 * Admin → Captura LHG: step-by-step guide for the workshop's serial capture program and buttons
 * that start it on the laptop where it is installed.
 */
export function LhgCaptureAdmin() {
  const [folder, setFolder] = useState(() => localStorage.getItem(FOLDER_KEY) ?? DEFAULT_LHG_FOLDER);
  const normalized = normalizeLhgFolder(folder);

  const downloadRegister = () => {
    if (!normalized) return;
    localStorage.setItem(FOLDER_KEY, normalized);
    downloadReg('botones-captura-lhg.reg', buildRegisterReg(normalized));
    toast.success('Ábrelo con doble clic y acepta los avisos de Windows');
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <p className="text-sm text-slate-300">
          El programa de captura lee el número de serie de los MikroTik que conectas al cable y lo guarda en
          el Excel <Code>Recuperación de equipos de red.xlsx</Code>, una hoja por modelo. Después ese Excel se
          sube aquí en la pestaña <strong>Importar</strong>.
        </p>
        {!isWindows && (
          <p className="flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            Los botones solo funcionan en la laptop con Windows donde está el programa. Desde aquí puedes leer
            los pasos.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <LaunchButton action="run" icon={Play} primary>
            Abrir captura
          </LaunchButton>
          <LaunchButton action="folder" icon={FolderOpen}>
            Abrir carpeta
          </LaunchButton>
        </div>
        {isWindows && (
          <p className="text-xs text-slate-500">
            Si un botón no hace nada, falta el paso 2 de "Preparar la laptop" (o cambiaste la carpeta de
            lugar).
          </p>
        )}
      </Card>

      <Section icon={Wrench} title="Preparar la laptop (una sola vez)">
        <Steps>
          <li className="space-y-2">
            <p>
              Copia la carpeta <Code>Seriales LHG</Code> completa a la laptop y escribe aquí dónde quedó.
            </p>
            <Field
              label="Carpeta del programa"
              htmlFor="lhg-folder"
              error={normalized ? undefined : 'Escribe la ruta completa, por ejemplo C:\\INDEX\\Seriales LHG'}
              hint="Sin comillas ni los signos % ^ ! & | < >."
            >
              <Input
                id="lhg-folder"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                invalid={!normalized}
                spellCheck={false}
                className="font-mono text-sm"
              />
            </Field>
          </li>
          <li className="space-y-2">
            <p>
              Activa los botones de esta página: descarga el archivo, ábrelo con doble clic y responde{' '}
              <strong>Sí</strong> y luego <strong>Aceptar</strong>. No necesita administrador. La primera vez
              que presiones un botón, Chrome pregunta si quieres abrir la aplicación: marca{' '}
              <strong>Permitir siempre</strong> y dale <strong>Abrir</strong>.
            </p>
            <Button variant="secondary" onClick={downloadRegister} disabled={!normalized || !isWindows}>
              <Download className="size-4" aria-hidden /> Descargar botones-captura-lhg.reg
            </Button>
          </li>
          <li>
            Pon WinBox 4 en <Code>C:\INDEX\WinBox_Windows\WinBox.exe</Code> (si está en otra carpeta, la
            calibración te pide la ruta).
          </li>
          <li>
            Al adaptador USB‑Ethernet ponle IP fija <Code>192.168.88.31</Code>, máscara{' '}
            <Code>255.255.255.0</Code> y sin puerta de enlace.
          </li>
          <li className="space-y-2">
            <p>
              Instala. Si la laptop no tiene Python se abre la página de descarga: instálalo marcando{' '}
              <strong>Add python.exe to PATH</strong> y vuelve a presionar Instalar. Al terminar las librerías
              se abre la calibración sola.
            </p>
            <LaunchButton action="install" icon={Download}>
              Instalar
            </LaunchButton>
          </li>
          <li className="space-y-2">
            <p>
              Calibra. Elige el adaptador y conecta una LHG de fábrica. Cuando suene el beep, haz en WinBox
              los clics que te pide: <strong>Cancel</strong> del aviso, <strong>System</strong>,{' '}
              <strong>RouterBOARD</strong>, las letras <strong>Serial Number</strong> y el número de serie. Si
              dice <strong>PRUEBA OK</strong>, la laptop quedó lista.
            </p>
            <LaunchButton action="calibrate" icon={Crosshair}>
              Calibrar
            </LaunchButton>
          </li>
          <li>
            La primera vez que corra, Windows pregunta si Python puede usar la red: dale{' '}
            <strong>Permitir</strong> y marca también redes públicas. Si no, no detecta las LHG.
          </li>
        </Steps>
      </Section>

      <Section icon={Play} title="Capturar seriales">
        <Steps>
          <li>Cierra el Excel: si está abierto no se puede guardar.</li>
          <li>Conecta el adaptador USB‑Ethernet.</li>
          <li className="space-y-2">
            <p>
              Abre la captura. Sale la ventana negra <strong>Captura LHG</strong>.
            </p>
            <LaunchButton action="run" icon={Play} primary>
              Abrir captura
            </LaunchButton>
          </li>
          <li>
            Conecta un equipo, o varios con un switch. La LHG tarda de 30 a 45 segundos en arrancar; luego se
            lee en menos de un segundo.
          </li>
          <li>
            <strong>Dos tonos subiendo</strong> y <Code>OK Serial … -&gt; hoja …</Code>: quedó guardado.{' '}
            <strong>Dos tonos bajando</strong> y <Code>YA estaba guardada</Code>: es repetido y no se vuelve a
            guardar.
          </li>
          <li>
            Si dice <Code>Sigo con Winbox</Code>, no muevas el mouse unos 10 segundos: el programa da los
            clics.
          </li>
          <li>Al terminar, cierra la ventana negra.</li>
        </Steps>
      </Section>

      <Section icon={Camera} title="Equipos que no prenden">
        <Steps>
          <li>
            Con la captura abierta, toma foto a la etiqueta: de cerca, derecha, con buena luz y sin reflejo.
            Que se lean los renglones ID, E01 y SN.
          </li>
          <li className="space-y-2">
            <p>
              Pasa la foto a la carpeta <Code>fotos</Code> del programa (pueden ser muchas juntas). Se guarda
              como <strong>No funciona</strong> con la E01 en Observaciones.
            </p>
            <LaunchButton action="folder" icon={FolderOpen}>
              Abrir carpeta
            </LaunchButton>
          </li>
          <li>
            <Code>OK con dudas</Code>: revisa ese renglón contra la foto en <Code>fotos\guardadas</Code>.{' '}
            <Code>no pude leer la etiqueta</Code>: la foto queda en <Code>fotos\sin_leer</Code>; tómala otra
            vez más de cerca.
          </li>
        </Steps>
      </Section>

      <Section icon={FileSpreadsheet} title="Pasar los seriales a NetStock">
        <Steps>
          <li>
            En la pestaña <strong>Importar</strong> sube <Code>Recuperación de equipos de red.xlsx</Code> de
            la carpeta del programa (no una copia vieja de Descargas).
          </li>
          <li>
            Marca <strong>Crear en el catálogo los modelos que falten</strong> (MikroTik) y revisa la vista
            previa.
          </li>
          <li>
            Los equipos que ya estaban salen como <strong>Ya existe</strong> y no se duplican: puedes subir el
            mismo Excel cada vez que captures.
          </li>
        </Steps>
      </Section>

      <Section icon={TriangleAlert} title="Si algo falla">
        <dl className="space-y-2.5 text-sm">
          {[
            ['"No encuentro el adaptador"', 'Conéctalo o ponle la IP fija; el programa espera y sigue solo.'],
            ['No detecta la LHG', 'Espera a que arranque (30 a 45 s) y revisa el cable y el PoE.'],
            [
              'Falla seguido la lectura con WinBox',
              'No muevas el mouse mientras lee. Si cambiaste la escala de la pantalla o actualizaste WinBox, vuelve a calibrar.',
            ],
            [
              '"Ya hay otra ventana de captura abierta"',
              'Cierra la otra ventana negra y abre la captura otra vez.',
            ],
            ['"El Excel está ocupado"', 'Cierra el Excel; se guarda solo en cuanto se libera.'],
            [
              'Un botón no hace nada',
              'Descarga otra vez el archivo del paso 2 con la carpeta correcta y ábrelo.',
            ],
          ].map(([problem, fix]) => (
            <div key={problem}>
              <dt className="font-medium text-slate-200">{problem}</dt>
              <dd className="text-slate-400">{fix}</dd>
            </div>
          ))}
        </dl>
        {isWindows && (
          <Button
            variant="ghost"
            className="min-h-8 px-2 text-xs"
            onClick={() => downloadReg('quitar-botones-captura-lhg.reg', buildUnregisterReg())}
          >
            Quitar los botones de esta laptop
          </Button>
        )}
      </Section>
    </div>
  );
}
