/**
 * Layer 1 of label reading: barcodes/QR decoded on the device, no internet and no AI.
 * - Chrome on Android ships a native BarcodeDetector (fast, hardware-accelerated).
 * - Everywhere else (iOS Safari, desktop Firefox) we use the ZXing WebAssembly ponyfill.
 * The ponyfill is loaded on demand, and its WASM file is bundled with the app (not fetched
 * from a CDN) and precached by the service worker, so scanning works without signal.
 */

const FORMATS = [
  'code_128',
  'code_39',
  'code_93',
  'ean_13',
  'ean_8',
  'qr_code',
  'data_matrix',
  'itf',
  'upc_a',
];

export interface Detector {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
}

export interface DetectorInfo {
  detector: Detector;
  engine: 'native' | 'zxing';
}

interface DetectorConstructor {
  new (options?: { formats?: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
}

async function createZXingDetector(): Promise<Detector> {
  const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
    import('barcode-detector/ponyfill'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ]);
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
    },
  });
  return new BarcodeDetector({ formats: FORMATS as never });
}

export async function createDetector(): Promise<DetectorInfo> {
  const Native = (globalThis as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
  if (Native) {
    try {
      const supported = await Native.getSupportedFormats();
      const formats = FORMATS.filter((f) => supported.includes(f));
      if (formats.includes('code_128')) return { detector: new Native({ formats }), engine: 'native' };
    } catch {
      // fall through to the ponyfill
    }
  }
  return { detector: await createZXingDetector(), engine: 'zxing' };
}
