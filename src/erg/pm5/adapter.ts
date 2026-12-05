// Pm5BleAdapter: a real Concept2 PM5 over Web Bluetooth (Chrome / Edge).
//
// Flow (spec section 7):
//  1. connect() opens the browser's device chooser. It MUST be called from a click.
//  2. We connect, set the sample rate (500 ms by default), and subscribe to
//     0x0031 general status, 0x0032 additional status 1, 0x0035 stroke data and 0x0036 additional stroke data.
//  3. Every packet goes through Pm5Decoder, which emits ErgSample / StrokeEvent.
//  4. If the connection drops, status becomes 'lost'. reconnect() (also from a click) tries the
//     same device again without the chooser. The game never crashes on a lost erg.

import type { ErgAdapter, ErgSample, ErgStatus, Slot, StrokeEvent } from '../types';
import { Pm5Decoder } from './decoder';
import { dataViewToHex } from './parser';
import { PM5, SAMPLE_RATE, type SampleRateKey } from './uuids';

/** One raw packet, as stored in a recording (see recorder.ts). */
export interface RawPacket {
  t: number;     // ms since the recording started
  c: string;     // characteristic short id, e.g. '0035'
  hex: string;   // bytes as hex
}

/** How many times we try to open the Bluetooth connection before giving up (about 20 s). */
export const CONNECT_ATTEMPTS = 6;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Thrown when a connection attempt was called off (the tile was switched off or changed meanwhile). */
function cancelledError(): Error {
  const err = new Error('connection attempt cancelled');
  err.name = 'AbortError';
  return err;
}

const SUBSCRIBE = [PM5.GENERAL_STATUS, PM5.ADDITIONAL_STATUS_1, PM5.STROKE_DATA, PM5.ADDITIONAL_STROKE_DATA];

export function bluetoothAvailable(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.bluetooth;
}

export class Pm5BleAdapter implements ErgAdapter {
  status: ErgStatus = 'disconnected';
  label = 'PM5';
  error = '';
  connectMs = 0;                         // how long the last connection took
  attempt = 0;                           // current connection try (0 = not trying)
  decoder: Pm5Decoder;
  /** Raw packet listeners (used by the recorder). */
  rawListeners: ((p: { c: string; hex: string; t: number }) => void)[] = [];
  onStatusChange: () => void = () => {};
  /** Asks the manager whether another tile already uses this PM5 (returns that tile, or null). */
  takenBy: (deviceId: string) => Slot | null = () => null;

  private device: BluetoothDevice | null = null;
  /** The browser's id for the picked PM5 (stays the same while the page is open). */
  get deviceId(): string | null {
    return this.device?.id ?? null;
  }
  private sampleCbs: ((s: ErgSample) => void)[] = [];
  private strokeCbs: ((e: StrokeEvent) => void)[] = [];
  private chars: { ch: BluetoothRemoteGATTCharacteristic; fn: () => void }[] = [];
  private retryTimer: number | null = null;
  /** The reconnect that is running now, if any: a second request joins it instead of starting another. */
  private inFlight: Promise<void> | null = null;
  private rateChar: BluetoothRemoteGATTCharacteristic | null = null;
  /**
   * Goes up on every disconnect(). Each connection attempt remembers the number it started with; if it
   * has changed when the chooser or Bluetooth answers, the attempt was called off and must not connect.
   */
  private generation = 0;
  private stale(gen: number) {
    return gen !== this.generation;
  }

  constructor(public slot: Slot, private sampleRate: SampleRateKey = '500ms', waitForStatus = false) {
    this.decoder = new Pm5Decoder(
      slot,
      (s) => this.sampleCbs.forEach((cb) => cb(s)),
      (e) => this.strokeCbs.forEach((cb) => cb(e)),
    );
    this.decoder.waitForStatus = waitForStatus;
  }

  onSample(cb: (s: ErgSample) => void) {
    this.sampleCbs.push(cb);
  }
  onStroke(cb: (e: StrokeEvent) => void) {
    this.strokeCbs.push(cb);
  }

  private setStatus(s: ErgStatus) {
    this.status = s;
    this.onStatusChange();
  }

  /** Opens the chooser and connects. Call from a button click. */
  async connect(): Promise<void> {
    if (!navigator.bluetooth) throw new Error('This browser has no Bluetooth. Use Chrome or Edge.');
    this.error = '';
    const before = this.status;
    const gen = this.generation;
    this.setStatus('connecting');
    try {
      const device = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: 'PM5' }, { services: [PM5.DISCOVERY_SERVICE] }],
        optionalServices: [PM5.DEVICE_INFO_SERVICE, PM5.CONTROL_SERVICE, PM5.ROWING_SERVICE],
      });
      // The tile was switched off (or changed) while the chooser was open: leave this PM5 alone.
      if (this.stale(gen)) throw cancelledError();
      // Picked a PM5 that another tile already uses: say so instead of stealing its connection.
      const other = this.takenBy(device.id);
      if (other !== null) {
        const err = new Error(`already on erg ${other}`);
        err.name = 'TakenError';
        (err as Error & { slot?: Slot }).slot = other;
        throw err;
      }
      if (this.device && this.device !== device) this.releaseDevice(); // picked a different PM5: let the old one go
      if (this.device !== device) {
        this.device = device;
        device.addEventListener('gattserverdisconnected', this.onDisconnected);
      }
      this.label = device.name ?? 'PM5';
      await this.setup(gen);
    } catch (e) {
      if (this.stale(gen)) throw e; // called off: this adapter stays switched off, no error to show
      this.error = (e as Error).message ?? String(e);
      // Cancel in the chooser, or a PM5 that is already on another tile: nothing changed here.
      const name = (e as Error)?.name;
      if ((name === 'NotFoundError' || name === 'TakenError') && before === 'connected' && this.device?.gatt?.connected) this.setStatus('connected');
      else this.setStatus(this.device ? 'lost' : 'disconnected');
      throw e;
    }
  }

  /** Try the same PM5 again (no chooser). Call from a click. */
  async reconnect(): Promise<void> {
    if (!this.device) return this.connect();
    // Never run two connection loops on the same PM5 (e.g. the Reconnect button while an automatic
    // retry is already busy): join the one that is running, and cancel any retry that is waiting.
    if (this.inFlight) return this.inFlight;
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.inFlight = this.reconnectOnce().finally(() => (this.inFlight = null));
    return this.inFlight;
  }

  private async reconnectOnce(): Promise<void> {
    this.error = '';
    const gen = this.generation;
    this.setStatus('connecting');
    try {
      await this.setup(gen);
    } catch (e) {
      if (this.stale(gen)) throw e;
      this.error = (e as Error).message ?? String(e);
      this.setStatus('lost');
      throw e;
    }
  }

  /**
   * Windows Bluetooth often fails the first GATT connection ("Connection attempt failed"),
   * especially right after the chooser. So we try several times, with a growing pause,
   * for about 20 seconds in total before giving up.
   */
  private async setup(gen: number) {
    const started = performance.now();
    let lastError: unknown;
    for (this.attempt = 1; this.attempt <= CONNECT_ATTEMPTS; this.attempt++) {
      if (this.stale(gen)) break;
      this.onStatusChange(); // show "attempt 2 of 6" on screen
      try {
        await this.setupOnce(gen);
        this.connectMs = performance.now() - started;
        this.attempt = 0;
        this.setStatus('connected');
        return;
      } catch (e) {
        lastError = e;
        console.warn(`[PM5] connect attempt ${this.attempt} failed`, e);
        try {
          this.device?.gatt?.disconnect(); // start clean on the next try
        } catch {
          /* ignore */
        }
        if (this.attempt < CONNECT_ATTEMPTS) await sleep(1000 * this.attempt);
      }
    }
    this.attempt = 0;
    if (this.stale(gen)) throw cancelledError();
    throw lastError;
  }

  private async setupOnce(gen: number) {
    const server = await this.device!.gatt!.connect();
    if (this.stale(gen)) {
      // Switched off while Bluetooth was connecting: close the link we just opened, and stop.
      this.retire();
      throw cancelledError();
    }
    const rowing = await server.getPrimaryService(PM5.ROWING_SERVICE);

    // Sample rate: how often the status packets (0x0031/0x0032) arrive. Strokes always come per stroke.
    try {
      this.rateChar = await rowing.getCharacteristic(PM5.SAMPLE_RATE);
      await this.rateChar.writeValue(new Uint8Array([SAMPLE_RATE[this.sampleRate]]));
    } catch (e) {
      this.rateChar = null;
      console.warn('[PM5] could not set sample rate, using the default (500 ms)', e);
    }

    // Remove listeners from a previous connection so packets are not counted twice after a reconnect.
    for (const { ch, fn } of this.chars) ch.removeEventListener('characteristicvaluechanged', fn);
    this.chars = [];
    for (const uuid of SUBSCRIBE) {
      const ch = await rowing.getCharacteristic(uuid);
      const short = uuid.slice(4, 8);
      const fn = () => {
        const dv = ch.value;
        if (!dv) return;
        const t = performance.now();
        try {
          this.decoder.handle(short, dv, t);
        } catch (err) {
          console.warn('[PM5] bad packet', short, err); // never let one odd packet stop the game
        }
        if (this.rawListeners.length) {
          const hex = dataViewToHex(dv);
          this.rawListeners.forEach((l) => l({ c: short, hex, t }));
        }
      };
      ch.addEventListener('characteristicvaluechanged', fn);
      this.chars.push({ ch, fn });
      await ch.startNotifications();
    }
    if (this.stale(gen)) {
      this.retire();
      throw cancelledError();
    }
  }

  /** Stop listening and close the Bluetooth link, but remember the PM5 (for a later Connect). */
  private retire() {
    for (const { ch, fn } of this.chars) ch.removeEventListener('characteristicvaluechanged', fn);
    this.chars = [];
    this.rateChar = null;
    try {
      this.device?.gatt?.disconnect();
    } catch {
      /* already gone */
    }
  }

  private onDisconnected = () => {
    if (this.status === 'disconnected') return; // we disconnected on purpose
    if (this.status === 'connecting') return; // a failed try inside setup(): it retries by itself
    this.setStatus('lost');
    this.scheduleRetry(1);
  };

  /**
   * Reconnecting to a device we already picked does not need a click, so we retry by ourselves:
   * after 2 s, 4 s, 6 s ... up to 10 tries. The lobby also has a Reconnect button.
   */
  private scheduleRetry(attempt: number) {
    if (this.retryTimer !== null || attempt > 10) return;
    this.retryTimer = window.setTimeout(async () => {
      this.retryTimer = null;
      if (this.status !== 'lost') return;
      try {
        await this.reconnect();
      } catch {
        this.scheduleRetry(attempt + 1);
      }
    }, 2000 * attempt);
  }

  /** Called by the game loop so half-received strokes still fire after 300 ms. */
  step(nowMs: number) {
    this.decoder.tick(nowMs);
  }

  /** Change the sample rate; applied straight away if connected, and on every later (re)connect. */
  async setSampleRate(key: SampleRateKey): Promise<void> {
    if (key === this.sampleRate) return;
    this.sampleRate = key;
    if (this.status !== 'connected' || !this.rateChar) return;
    try {
      await this.rateChar.writeValue(new Uint8Array([SAMPLE_RATE[key]]));
    } catch (e) {
      console.warn('[PM5] could not change sample rate', e);
    }
  }

  /** Stop listening to the current device and close its connection. */
  private releaseDevice() {
    const d = this.device;
    if (!d) return;
    d.removeEventListener('gattserverdisconnected', this.onDisconnected);
    for (const { ch, fn } of this.chars) ch.removeEventListener('characteristicvaluechanged', fn);
    this.chars = [];
    this.rateChar = null;
    try {
      d.gatt?.disconnect();
    } catch {
      /* already gone */
    }
    this.device = null;
  }

  disconnect(): void {
    this.generation++; // calls off any connection attempt still waiting for the chooser or Bluetooth
    this.status = 'disconnected';
    this.attempt = 0;
    if (this.retryTimer !== null) window.clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.retire();
    this.onStatusChange();
  }
}
