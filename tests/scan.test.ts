import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { Window } from 'happy-dom';
import { hydrate, linkBarcode } from '../src/lib/store';
import { openScanSheet } from '../src/ui/sheets/scan';

const KNOWN_CODE = '4006381333931';
const UNKNOWN_CODE = '96385074';

interface MockTrack {
  stop: ReturnType<typeof mock>;
  getCapabilities: () => Record<string, unknown>;
  applyConstraints: () => Promise<void>;
}

interface MockStream {
  track: MockTrack;
  getTracks: () => MockTrack[];
  getVideoTracks: () => MockTrack[];
}

function fakeStream(): MockStream {
  const track: MockTrack = {
    stop: mock(() => undefined),
    getCapabilities: () => ({}),
    applyConstraints: async () => undefined,
  };
  return {
    track,
    getTracks: () => [track],
    getVideoTracks: () => [track],
  };
}

function installDom(): Window {
  const window = new Window({ url: 'http://localhost/' });
  Object.defineProperty(window.HTMLVideoElement.prototype, 'readyState', {
    configurable: true,
    get: () => 2,
  });
  Object.defineProperty(window.HTMLVideoElement.prototype, 'srcObject', {
    configurable: true,
    get(this: HTMLVideoElement & { __stream?: unknown }) {
      return this.__stream ?? null;
    },
    set(this: HTMLVideoElement & { __stream?: unknown }, value: unknown) {
      this.__stream = value;
    },
  });
  window.HTMLVideoElement.prototype.play = async () => undefined;

  const runtime = globalThis as unknown as {
    window: Window;
    document: Document;
    navigator: Navigator;
  };
  runtime.window = window;
  runtime.document = window.document as unknown as Document;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    writable: true,
    value: window.navigator,
  });
  return window;
}

function installBarcodeDetector(
  window: Window,
  detect: () => Promise<Array<{ rawValue: string }>>
): { detect: ReturnType<typeof mock>; formats: ReturnType<typeof mock> } {
  const detectMock = mock(detect);
  const formats = mock(async () => ['ean_13', 'ean_8', 'upc_a', 'upc_e']);
  class MockBarcodeDetector {
    static getSupportedFormats = formats;

    detect = detectMock;
  }
  Object.defineProperty(window, 'BarcodeDetector', {
    configurable: true,
    value: MockBarcodeDetector,
  });
  return { detect: detectMock, formats };
}

function installCamera(
  window: Window,
  implementation: () => Promise<MockStream>
): ReturnType<typeof mock> {
  const getUserMedia = mock(implementation);
  Object.defineProperty(window.navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
  return getUserMedia;
}

async function settle(ms = 10): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function scanDialog(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>('dialog[aria-label="Scan barcode"]');
}

beforeEach(() => {
  installDom();
});

afterEach(() => {
  document.querySelectorAll('dialog[open]').forEach((dialog) => {
    try {
      dialog.querySelector<HTMLElement>('[data-close]')?.click();
      (dialog as HTMLDialogElement).close();
    } catch {
      // The dialog may already have closed itself.
    }
  });
  document.body.innerHTML = '';
});

describe('barcode scanner lifecycle', () => {
  test('permission denial falls back to manual entry without starting a stream', async () => {
    const window = (globalThis as unknown as { window: Window }).window;
    const getUserMedia = installCamera(window, async () => {
      throw new DOMException('denied', 'NotAllowedError');
    });
    installBarcodeDetector(window, async () => []);
    hydrate({ entries: [] });

    openScanSheet({ onFood: () => undefined });
    await settle();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(document.querySelector('#scan-status')?.textContent).toBe(
      'Camera permission was declined.'
    );
    expect(document.querySelector('#scan-placeholder')?.hasAttribute('hidden')).toBe(false);
    expect(document.querySelector<HTMLVideoElement>('#scan-video')?.hidden).toBe(true);
    expect(document.querySelector('#scan-stage')?.classList.contains('is-off')).toBe(true);
  });

  test('a detected known code opens the food callback and stops the camera', async () => {
    const window = (globalThis as unknown as { window: Window }).window;
    const stream = fakeStream();
    installCamera(window, async () => stream);
    const { detect } = installBarcodeDetector(window, async () => [{ rawValue: KNOWN_CODE }]);
    hydrate({ entries: [] });
    linkBarcode(KNOWN_CODE, 'oats-dry');
    const onFood = mock(() => undefined);

    openScanSheet({ onFood });
    await settle(30);

    expect(detect).toHaveBeenCalled();
    expect(onFood).toHaveBeenCalledWith('oats-dry', KNOWN_CODE);
    expect(stream.track.stop).toHaveBeenCalled();
    expect(scanDialog()).toBeNull();
  });

  test('an unknown code stops scanning and keeps a linkable result on screen', async () => {
    const window = (globalThis as unknown as { window: Window }).window;
    const stream = fakeStream();
    installCamera(window, async () => stream);
    installBarcodeDetector(window, async () => [{ rawValue: UNKNOWN_CODE }]);
    hydrate({ entries: [] });
    const onFood = mock(() => undefined);

    openScanSheet({ onFood });
    await settle(30);

    expect(onFood).not.toHaveBeenCalled();
    expect(stream.track.stop).toHaveBeenCalled();
    expect(scanDialog()).not.toBeNull();
    const result = document.querySelector<HTMLElement>('#scan-result');
    expect(result?.hidden).toBe(false);
    expect(result?.textContent).toContain('This code is not linked to a food yet.');
    expect(result?.textContent).toContain('96385074');
  });

  test('closing the sheet stops the camera track and clears the video source', async () => {
    const window = (globalThis as unknown as { window: Window }).window;
    const stream = fakeStream();
    installCamera(window, async () => stream);
    installBarcodeDetector(window, async () => []);
    hydrate({ entries: [] });

    openScanSheet({ onFood: () => undefined });
    await settle();

    const video = document.querySelector<HTMLVideoElement>('#scan-video');
    expect(video?.srcObject).toBe(stream);
    scanDialog()?.querySelector<HTMLElement>('[data-close]')?.click();

    expect(stream.track.stop).toHaveBeenCalled();
    expect(video?.srcObject).toBeNull();
    expect(scanDialog()).toBeNull();
  });

  test('a setup failure after the stream starts still stops the camera', async () => {
    const window = (globalThis as unknown as { window: Window }).window;
    const stream = fakeStream();
    stream.track.getCapabilities = () => {
      throw new Error('capabilities unavailable');
    };
    installCamera(window, async () => stream);
    const { detect } = installBarcodeDetector(window, async () => [{ rawValue: KNOWN_CODE }]);
    hydrate({ entries: [] });

    openScanSheet({ onFood: () => undefined });
    await settle(30);

    expect(stream.track.stop).toHaveBeenCalled();
    expect(document.querySelector('#scan-status')?.textContent).toBe(
      'The camera could not start.'
    );
    expect(detect).not.toHaveBeenCalled();
  });

  test('closing while video starts does not build a detector or restart scanning', async () => {
    const window = (globalThis as unknown as { window: Window }).window;
    const stream = fakeStream();
    let resolvePlay: (() => void) | undefined;
    window.HTMLVideoElement.prototype.play = mock(
      () => new Promise<void>((resolve) => {
        resolvePlay = resolve;
      })
    );
    installCamera(window, async () => stream);
    const { formats, detect } = installBarcodeDetector(window, async () => [
      { rawValue: KNOWN_CODE },
    ]);
    hydrate({ entries: [] });

    openScanSheet({ onFood: () => undefined });
    await settle();
    expect(window.HTMLVideoElement.prototype.play).toHaveBeenCalled();

    scanDialog()?.querySelector<HTMLElement>('[data-close]')?.click();
    resolvePlay?.();
    await settle();

    expect(stream.track.stop).toHaveBeenCalled();
    expect(formats).not.toHaveBeenCalled();
    expect(detect).not.toHaveBeenCalled();
    expect(scanDialog()).toBeNull();
  });

  test('lazily loads the 1D decoder when BarcodeDetector is unavailable', async () => {
    const window = (globalThis as unknown as { window: Window }).window;
    const stream = fakeStream();
    installCamera(window, async () => stream);
    hydrate({ entries: [] });
    linkBarcode(KNOWN_CODE, 'oats-dry');
    const controls = { stop: mock(() => undefined) };
    const decode = mock(
      async (
        _video: HTMLVideoElement,
        callback: (result: { getText(): string } | undefined) => void
      ) => {
        callback({ getText: () => KNOWN_CODE });
        return controls;
      }
    );
    const { BrowserMultiFormatOneDReader } = await import('@zxing/browser');
    const prototype = BrowserMultiFormatOneDReader.prototype as unknown as {
      decodeFromVideoElement: typeof decode;
    };
    const original = prototype.decodeFromVideoElement;
    prototype.decodeFromVideoElement = decode;
    const onFood = mock(() => undefined);

    try {
      openScanSheet({ onFood });
      await settle(100);

      expect(decode).toHaveBeenCalled();
      expect(onFood).toHaveBeenCalledWith('oats-dry', KNOWN_CODE);
      expect(stream.track.stop).toHaveBeenCalled();
      expect(controls.stop).toHaveBeenCalled();
      expect(scanDialog()).toBeNull();
    } finally {
      prototype.decodeFromVideoElement = original;
    }
  });

  test('a failed lazy decoder leaves manual entry open and stops the camera', async () => {
    const window = (globalThis as unknown as { window: Window }).window;
    const stream = fakeStream();
    installCamera(window, async () => stream);
    hydrate({ entries: [] });
    const { BrowserMultiFormatOneDReader } = await import('@zxing/browser');
    const prototype = BrowserMultiFormatOneDReader.prototype as unknown as {
      decodeFromVideoElement: (video: HTMLVideoElement, callback: unknown) => Promise<unknown>;
    };
    const original = prototype.decodeFromVideoElement;
    prototype.decodeFromVideoElement = async () => {
      throw new Error('decoder unavailable');
    };
    const onFood = mock(() => undefined);

    try {
      openScanSheet({ onFood });
      await settle(100);

      expect(onFood).not.toHaveBeenCalled();
      expect(stream.track.stop).toHaveBeenCalled();
      expect(document.querySelector('#scan-status')?.textContent).toBe(
        'Barcode scanner could not load. Enter the number below.'
      );
      expect(document.querySelector('#scan-manual')).not.toBeNull();
      expect(scanDialog()).not.toBeNull();
    } finally {
      prototype.decodeFromVideoElement = original;
    }
  });

  test('closing before camera permission resolves stops the late stream', async () => {
    const window = (globalThis as unknown as { window: Window }).window;
    const stream = fakeStream();
    let resolveStream: ((value: MockStream) => void) | undefined;
    const pending = new Promise<MockStream>((resolve) => {
      resolveStream = resolve;
    });
    installCamera(window, () => pending);
    installBarcodeDetector(window, async () => []);
    hydrate({ entries: [] });

    openScanSheet({ onFood: () => undefined });
    scanDialog()?.querySelector<HTMLElement>('[data-close]')?.click();
    resolveStream?.(stream);
    await settle();

    expect(stream.track.stop).toHaveBeenCalled();
    expect(scanDialog()).toBeNull();
  });
});
