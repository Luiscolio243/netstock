import { describe, expect, it } from 'vitest';
import {
  buildRegisterReg,
  buildUnregisterReg,
  lhgCommand,
  lhgUrl,
  normalizeLhgFolder,
  regFileBlob,
} from './lhg-launcher';

describe('normalizeLhgFolder', () => {
  it('accepts a drive path and trims slashes and spaces', () => {
    expect(normalizeLhgFolder('  C:\\INDEX\\Seriales LHG\\ ')).toBe('C:\\INDEX\\Seriales LHG');
    expect(normalizeLhgFolder('d:/Trabajo/Captura Ñandú')).toBe('d:\\Trabajo\\Captura Ñandú');
  });

  it('refuses relative paths, drive roots and network shares', () => {
    expect(normalizeLhgFolder('Seriales LHG')).toBeNull();
    expect(normalizeLhgFolder('C:\\')).toBeNull();
    expect(normalizeLhgFolder('\\\\server\\share')).toBeNull();
    expect(normalizeLhgFolder('C:\\a\\\\b')).toBeNull();
  });

  it('refuses characters cmd.exe would interpret', () => {
    for (const bad of ['"', '%', '^', '!', '&', '|', '<', '>', '*', '?', '\n']) {
      expect(normalizeLhgFolder(`C:\\x${bad}y`)).toBeNull();
    }
  });
});

describe('registry files', () => {
  const folder = 'C:\\INDEX\\Seriales LHG';

  it('runs one fixed batch file per action and never forwards the URL', () => {
    expect(lhgCommand(folder, 'run')).toBe('cmd.exe /d /c call "C:\\INDEX\\Seriales LHG\\correr.bat"');
    expect(lhgCommand(folder, 'folder')).toBe('explorer.exe "C:\\INDEX\\Seriales LHG"');
    expect(buildRegisterReg(folder)).not.toContain('%1');
  });

  it('escapes backslashes and quotes for the registry editor', () => {
    const reg = buildRegisterReg(folder);
    expect(reg.startsWith('Windows Registry Editor Version 5.00\r\n')).toBe(true);
    expect(reg).toContain(
      '[HKEY_CURRENT_USER\\Software\\Classes\\netstock-lhg-calibrate\\shell\\open\\command]',
    );
    expect(reg).toContain('@="cmd.exe /d /c call \\"C:\\\\INDEX\\\\Seriales LHG\\\\calibrar.bat\\""');
    expect(reg).toContain('"URL Protocol"=""');
  });

  it('removes every scheme it registers', () => {
    const reg = buildUnregisterReg();
    for (const action of ['install', 'calibrate', 'run', 'folder']) {
      expect(reg).toContain(`[-HKEY_CURRENT_USER\\Software\\Classes\\netstock-lhg-${action}]`);
    }
    expect(lhgUrl('run')).toBe('netstock-lhg-run:');
  });

  it('writes UTF-16LE with a byte order mark', async () => {
    const bytes = new Uint8Array(await regFileBlob('Añ').arrayBuffer());
    expect([...bytes]).toEqual([0xff, 0xfe, 0x41, 0x00, 0xf1, 0x00]);
  });
});
