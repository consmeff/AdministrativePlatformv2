import { Injectable, NgZone, inject, signal } from '@angular/core';
// Types only: the library is loaded at runtime as classic scripts (below),
// because it does a bare `import 'WebSdk'` that bundlers can't resolve.
import type {
  FingerprintReader,
  SampleFormat as DpSampleFormat,
} from '@digitalpersona/devices';

/**
 * - `unavailable`: the HID DigitalPersona Lite Client isn't running on this PC
 * - `no-device`: the client runs but no reader is plugged in
 * - `listening`: waiting for a finger
 */
export type ReaderState =
  | 'idle'
  | 'loading'
  | 'unavailable'
  | 'no-device'
  | 'listening'
  | 'error';

/**
 * HID's scripts, copied from node_modules by angular.json. Order matters:
 * WebSdk defines the `WebSdk` global, then the UMD bundles define
 * `window.dp.core` and `window.dp.devices`.
 */
const DP_SCRIPTS = [
  'vendor/digitalpersona/websdk.client.ui.min.js',
  'vendor/digitalpersona/core/index.umd.min.js',
  'vendor/digitalpersona/devices/index.umd.min.js',
];

interface DpDevicesGlobal {
  FingerprintReader: typeof FingerprintReader;
  SampleFormat: typeof DpSampleFormat;
}

function devicesGlobal(): DpDevicesGlobal | undefined {
  return (window as unknown as { dp?: { devices?: DpDevicesGlobal } }).dp
    ?.devices;
}

/** Quality codes worth telling the person at the reader about. */
const QUALITY_HINTS: Record<number, string> = {
  1: 'No finger detected. Place the finger flat on the reader.',
  2: 'Image too light. Press a little harder.',
  3: 'Image too dark. Press a little lighter.',
  6: 'Not enough detail. Place more of the finger on the reader.',
  7: 'Finger not centred. Place it in the middle of the reader.',
  8: 'That was not read as a finger. Try again.',
  14: 'Too fast. Hold the finger still a moment longer.',
  19: 'Pressing too hard.',
  20: 'Pressing too lightly.',
  21: 'Finger is wet. Dry it and try again.',
};

let libraryPromise: Promise<DpDevicesGlobal> | null = null;

function loadScript(path: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL(path, document.baseURI).toString();
    script.async = false;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error('Could not load the fingerprint reader library.'));
    };
    document.head.appendChild(script);
  });
}

/** Loads HID's library once per page, only when a reader is first needed. */
function loadDevicesLibrary(): Promise<DpDevicesGlobal> {
  const loaded = devicesGlobal();
  if (loaded) {
    return Promise.resolve(loaded);
  }
  libraryPromise ??= (async () => {
    for (const path of DP_SCRIPTS) {
      await loadScript(path);
    }
    const library = devicesGlobal();
    if (!library) {
      throw new Error('Could not load the fingerprint reader library.');
    }
    return library;
  })().catch((error) => {
    libraryPromise = null;
    throw error;
  });
  return libraryPromise;
}

/** The library sends base64url; the API expects standard base64. */
function toBase64(base64Url: string): string {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padding = (4 - (base64.length % 4)) % 4;
  return base64 + '='.repeat(padding);
}

/**
 * Wraps HID's FingerprintReader (U.are.U 4500 through the DigitalPersona
 * Lite Client). One page listens at a time: `start` hands every capture to
 * `onSample` as base64 until `stop`. The app never compares fingerprints;
 * captures go to the server as they are.
 */
@Injectable({
  providedIn: 'root',
})
export class FingerprintReaderService {
  private readonly zone = inject(NgZone);

  readonly state = signal<ReaderState>('idle');
  /** A hint about the last capture, or why the reader can't be used. */
  readonly message = signal('');

  private reader: FingerprintReader | null = null;
  private onSample: ((sample: string) => void) | null = null;
  /** Bumped by stop() so a slow start() that loses the race backs out. */
  private session = 0;

  async start(onSample: (sample: string) => void): Promise<void> {
    const session = ++this.session;
    this.onSample = onSample;
    this.state.set('loading');
    this.message.set('');

    try {
      const { FingerprintReader, SampleFormat } = await loadDevicesLibrary();
      if (session !== this.session) {
        return;
      }

      this.reader ??= this.createReader(FingerprintReader);
      const devices = await this.reader.enumerateDevices();
      if (session !== this.session) {
        return;
      }
      if (devices.length === 0) {
        this.set(
          'no-device',
          'No fingerprint reader found. Plug in the reader.',
        );
        return;
      }

      // Raw image; the server is told it is CAPTURE_SAMPLE_FORMAT.
      await this.reader.startAcquisition(SampleFormat.Raw);
      if (session !== this.session) {
        await this.reader.stopAcquisition().catch(() => undefined);
        return;
      }
      this.set('listening', '');
    } catch (error) {
      if (session !== this.session) {
        return;
      }
      this.set(
        'unavailable',
        error instanceof Error && error.message.includes('library')
          ? error.message
          : 'The fingerprint reader service is not running on this PC. ' +
              'Install the HID DigitalPersona Lite Client, or mark students manually.',
      );
    }
  }

  async stop(): Promise<void> {
    this.session++;
    this.onSample = null;
    this.state.set('idle');
    this.message.set('');
    if (this.reader) {
      await this.reader.stopAcquisition().catch(() => undefined);
    }
  }

  private createReader(
    ReaderCtor: typeof FingerprintReader,
  ): FingerprintReader {
    const reader = new ReaderCtor();

    // WebSdk callbacks run outside Angular; bring state changes back in.
    reader.onSamplesAcquired = (event) =>
      this.zone.run(() => {
        const first = event.samples?.[0] as unknown;
        const data =
          typeof first === 'string'
            ? first
            : (first as { Data?: string } | undefined)?.Data;
        if (data && this.onSample) {
          this.message.set('');
          this.onSample(toBase64(data));
        }
      });

    reader.onQualityReported = (event) =>
      this.zone.run(() => {
        const hint = QUALITY_HINTS[event.quality];
        if (hint) {
          this.message.set(hint);
        }
      });

    reader.onDeviceConnected = () =>
      this.zone.run(() => {
        if (this.onSample && this.state() === 'no-device') {
          void this.start(this.onSample);
        }
      });

    reader.onDeviceDisconnected = () =>
      this.zone.run(() => {
        if (this.onSample) {
          this.set('no-device', 'The fingerprint reader was unplugged.');
        }
      });

    reader.onErrorOccurred = (event) =>
      this.zone.run(() =>
        this.set(
          'error',
          `The reader reported an error (code ${event.error}).`,
        ),
      );

    reader.onCommunicationFailed = () =>
      this.zone.run(() => {
        if (this.onSample) {
          this.set(
            'unavailable',
            'Lost contact with the fingerprint reader service on this PC.',
          );
        }
      });

    return reader;
  }

  private set(state: ReaderState, message: string): void {
    this.state.set(state);
    this.message.set(message);
  }
}
