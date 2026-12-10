/**
 * Opens the workshop's serial capture program (the "Seriales LHG" folder: instalar.bat,
 * calibrar.bat, correr.bat) from NetStock.
 *
 * A web page cannot start programs on the PC, so each action is a custom URL scheme that the
 * user registers once on that laptop with a .reg file generated here. Each scheme runs one fixed
 * command and ignores the rest of the URL: a page that opens "netstock-lhg-run:anything" can only
 * start correr.bat, never pass it arguments.
 */

export const DEFAULT_LHG_FOLDER = 'C:\\INDEX\\Seriales LHG';

export type LhgAction = 'install' | 'calibrate' | 'run' | 'folder';

/** Batch file each action starts (folder opens the Explorer instead). */
const BATCH_FILES: Record<Exclude<LhgAction, 'folder'>, string> = {
  install: 'instalar.bat',
  calibrate: 'calibrar.bat',
  run: 'correr.bat',
};

const DESCRIPTIONS: Record<LhgAction, string> = {
  install: 'Captura LHG - instalar',
  calibrate: 'Captura LHG - calibrar',
  run: 'Captura LHG - correr',
  folder: 'Captura LHG - carpeta',
};

export const LHG_ACTIONS: LhgAction[] = ['install', 'calibrate', 'run', 'folder'];

export const lhgScheme = (action: LhgAction) => `netstock-lhg-${action}`;

/** The link a button opens: just the scheme, nothing the handler would read. */
export const lhgUrl = (action: LhgAction) => `${lhgScheme(action)}:`;

/**
 * Validates and normalizes the folder typed by the admin. The path ends up inside a cmd.exe
 * command line, so characters that cmd or `call` would interpret are refused instead of escaped.
 * Returns null when the path is not usable.
 */
export function normalizeLhgFolder(input: string): string | null {
  const folder = input.trim().replace(/\//g, '\\').replace(/\\+$/, '');
  if (!/^[A-Za-z]:\\[^\\]/.test(folder)) return null;
  // Control characters, quotes and cmd metacharacters (% ^ ! & | < >) plus wildcards.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f"%^!&|<>*?]/.test(folder)) return null;
  if (/\\\\/.test(folder)) return null;
  return folder;
}

/** Command line Windows runs for an action (before .reg escaping). */
export function lhgCommand(folder: string, action: LhgAction): string {
  if (action === 'folder') return `explorer.exe "${folder}"`;
  return `cmd.exe /d /c call "${folder}\\${BATCH_FILES[action]}"`;
}

/** A .reg string value: backslashes and quotes escaped. */
const regString = (value: string) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

const keyOf = (action: LhgAction) => `HKEY_CURRENT_USER\\Software\\Classes\\${lhgScheme(action)}`;

/** Contents of the .reg file that registers the four schemes for the current user (no admin). */
export function buildRegisterReg(folder: string): string {
  const lines = ['Windows Registry Editor Version 5.00', ''];
  for (const action of LHG_ACTIONS) {
    lines.push(
      `[${keyOf(action)}]`,
      `@=${regString(`URL:${DESCRIPTIONS[action]}`)}`,
      '"URL Protocol"=""',
      '',
      `[${keyOf(action)}\\shell\\open\\command]`,
      `@=${regString(lhgCommand(folder, action))}`,
      '',
    );
  }
  return lines.join('\r\n');
}

/** Contents of the .reg file that removes the schemes again. */
export function buildUnregisterReg(): string {
  const lines = ['Windows Registry Editor Version 5.00', ''];
  for (const action of LHG_ACTIONS) lines.push(`[-${keyOf(action)}]`, '');
  return lines.join('\r\n');
}

/**
 * Registry Editor reads .reg files as UTF-16LE with a BOM; that keeps accents in the folder
 * name (e.g. "Recuperación") intact.
 */
export function regFileBlob(contents: string): Blob {
  const bytes = new Uint8Array(2 + contents.length * 2);
  bytes[0] = 0xff;
  bytes[1] = 0xfe;
  for (let i = 0; i < contents.length; i++) {
    const code = contents.charCodeAt(i);
    bytes[2 + i * 2] = code & 0xff;
    bytes[3 + i * 2] = code >> 8;
  }
  return new Blob([bytes], { type: 'application/octet-stream' });
}
