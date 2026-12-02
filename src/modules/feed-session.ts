import { CONFIG } from '../config';
import { t } from '../i18n/messages';
import { GTFSRealtime } from 'gtfs-zone-web-common/gtfs/rt-poller';
import type {
  FeedStatus,
  FetchStartDetail,
} from 'gtfs-zone-web-common/gtfs/rt-poller';
import type {
  AlertRecord,
  RtExtras,
  RtShapeRecord,
  RtStopRecord,
  RtTripModificationsRecord,
  TripUpdateRecord,
} from 'gtfs-zone-web-common/gtfs/rt-types';
import type { VehiclePosition } from 'gtfs-zone-web-common/gtfs/rt-types';
import { FeedSessionBase } from 'gtfs-zone-web-common/gtfs/feed-session';
import { ParseCache } from 'gtfs-zone-web-common/gtfs/parse-cache';
import type { FeedLibrary } from 'gtfs-zone-web-common/ui/load-modal';
import { alertTripIds } from 'gtfs-zone-web-common/gtfs/alerts';
import { feedProgressIndicator } from 'gtfs-zone-web-common/ui/progress-indicator';
import { LoadCancelledError } from 'gtfs-zone-web-common/gtfs/feed-download';
import type {
  FeedSelection,
  RealtimeEndpointName,
  RealtimeSource,
  ScheduledSource,
} from 'gtfs-zone-web-common/gtfs/feed-selection';
import {
  REALTIME_ENDPOINT_LABELS,
  REALTIME_ENDPOINTS,
  hasAnyRealtimeUrl,
  isComplete,
  resolvedRealtimeUrls,
  resolvedScheduledUrl,
} from 'gtfs-zone-web-common/gtfs/feed-selection';

/**
 * The remembered poll interval, or the default. Anything not on the offered
 * menu is discarded — the dropdown could never show it back to the user.
 */
function readStoredIntervalMs(): number {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(CONFIG.RT_INTERVAL_KEY);
  } catch {
    // Storage unavailable; fall through to the default.
  }
  const parsed = Number(stored);
  return (CONFIG.RT_INTERVAL_OPTIONS_MS as readonly number[]).includes(parsed)
    ? parsed
    : CONFIG.RT_INTERVAL_DEFAULT_MS;
}

/** What the parse cache keeps with a stored feed, to rebuild its selection. */
interface StoredExtra {
  useCors: boolean;
  realtime: RealtimeSource | null;
}

export interface RealtimeCounts {
  vehicles: number;
  tripUpdates: number;
  alerts: number;
}

/**
 * Owns the loaded feeds: the scheduled dataset, the RT poller when the
 * selection has realtime, and the selection they came from. Schedules load
 * through the parse cache, which keeps only the feed in use. Everything that loads a feed goes through here so there is a
 * single place that reports progress and a single place the panel reads.
 *
 * Re-dispatches the poller's payload events, so consumers (map, alert badges,
 * panel) never have to re-subscribe when the poller is replaced.
 */
export class FeedSession extends FeedSessionBase {
  selection: FeedSelection | null = null;
  poller: GTFSRealtime | null = null;
  rtCounts: RealtimeCounts = { vehicles: 0, tripUpdates: 0, alerts: 0 };
  /**
   * Scheduled runs on the road at the last tick, before the worker's cap, or
   * null when vehicles are not simulated (a realtime feed, or nothing loaded).
   */
  scheduledRunning: number | null = null;
  protected parseCache = new ParseCache('viz');
  /** Placeholder files of stored uploads, to the entry each restores. */
  private uploadFiles = new WeakMap<File, string>();

  private intervalMs = readStoredIntervalMs();
  private simTimer: ReturnType<typeof setInterval> | null = null;

  /** The payload kinds the current source has not delivered a first round of. */
  private awaiting = new Set<RealtimeEndpointName>();
  private firstRound: Promise<void> = Promise.resolve();
  private finishFirstRound: () => void = () => {};

  /** Vehicles come from the timetable, not a realtime feed. */
  get simulating(): boolean {
    return this.simTimer !== null;
  }

  get status(): FeedStatus | null {
    return this.poller?.getStatus() ?? null;
  }

  /**
   * Resolves once every endpoint of the current source has applied its first
   * payload or failed its first fetch, or once that source is replaced.
   */
  realtimeSettled(): Promise<void> {
    return this.firstRound;
  }

  private beginFirstRound(kinds: RealtimeEndpointName[]): void {
    this.endFirstRound();
    this.awaiting = new Set(kinds);
    this.firstRound = new Promise((resolve) => {
      this.finishFirstRound = resolve;
    });
    if (this.awaiting.size === 0) {
      this.finishFirstRound();
    }
  }

  private landed(kind: RealtimeEndpointName): void {
    if (this.awaiting.delete(kind) && this.awaiting.size === 0) {
      this.finishFirstRound();
    }
  }

  private endFirstRound(): void {
    this.awaiting.clear();
    this.finishFirstRound();
  }

  /**
   * Load a complete selection: the schedule first, then the RT poller if it
   * names an endpoint. `storedId` restores that stored feed instead of
   * fetching the schedule. A selection with no schedule clears the current
   * one and starts only the poller.
   */
  async load(selection: FeedSelection, storedId?: string): Promise<void> {
    if (!isComplete(selection, { allowRealtimeOnly: true })) {
      throw new Error(t('load.incomplete'));
    }
    const previous = this.selection;
    this.selection = selection;
    const scheduled = selection.scheduled;
    if (!scheduled) {
      this.stopPoller();
      this.stopSimulation();
      this.clearSchedule();
      this.startPoller(selection);
      this.emitChange();
      return;
    }
    if (scheduled.kind === 'file') {
      storedId ??= this.uploadFiles.get(scheduled.file);
    }
    // The current schedule is released as the load starts, so its realtime
    // half stops with it.
    this.stopPoller();
    this.stopSimulation();
    try {
      const extra: StoredExtra = {
        useCors: scheduled.kind === 'url' && scheduled.useCors,
        realtime: selection.realtime,
      };
      await this.loadSchedule(
        storedId
          ? { stored: storedId }
          : scheduled.kind === 'file'
            ? { file: scheduled.file }
            : { url: resolvedScheduledUrl(scheduled) },
        scheduled.label,
        {
          sourceUrl: scheduled.kind === 'url' ? scheduled.url : undefined,
          extra,
        }
      );
    } catch (err) {
      // A cancelled load keeps the previous selection, so Reload can bring it
      // back, unless a newer load has already replaced it.
      if (err instanceof LoadCancelledError && this.selection === selection) {
        this.selection = previous;
      }
      throw err;
    }
    if (hasAnyRealtimeUrl(selection.realtime)) {
      this.startPoller(selection);
    } else {
      console.log('[FeedSession] no realtime endpoints; simulating vehicles');
      this.startSimulation();
    }
    this.emitChange();
  }

  /** The stored entry of the current schedule when it was uploaded. */
  get uploadId(): string | null {
    return this.scheduleEntry?.kind === 'upload' ? this.scheduleEntry.id : null;
  }

  /**
   * A stored upload as a file-backed schedule. The file is an empty
   * placeholder that `load` maps back to the entry. Null when it is gone.
   */
  uploadSource(id: string): ScheduledSource | null {
    const entry = this.parseCache.get(id);
    if (entry?.kind !== 'upload') {
      return null;
    }
    const file = new File([], entry.label);
    this.uploadFiles.set(file, id);
    return { kind: 'file', file, label: entry.label };
  }

  /** The selection a stored feed was loaded with, or null when it is gone. */
  storedSelection(id: string): FeedSelection | null {
    const entry = this.parseCache.get(id);
    if (!entry) {
      return null;
    }
    const extra = entry.extra as StoredExtra | undefined;
    if (entry.kind === 'upload') {
      return {
        scheduled: this.uploadSource(id),
        realtime: extra?.realtime ?? null,
      };
    }
    return {
      scheduled: {
        kind: 'url',
        url: entry.sourceUrl,
        useCors: extra?.useCors ?? true,
        label: entry.label,
      },
      realtime: extra?.realtime ?? null,
    };
  }

  /** The stored feeds, for the load modal's "Your feeds". */
  library(): FeedLibrary {
    return {
      feeds: this.parseCache.offers(this.scheduleEntry?.id ?? null),
      onDelete: (id) => this.parseCache.delete(id),
    };
  }

  /** Re-run the current selection from scratch: schedule download plus a fresh poller. */
  async reload(): Promise<void> {
    if (!this.selection) {
      return;
    }
    await this.load(this.selection);
  }

  /** The RT poll interval, remembered per-device across loads and sessions. */
  get pollIntervalMs(): number {
    return this.intervalMs;
  }

  setPollIntervalMs(intervalMs: number): void {
    this.intervalMs = intervalMs;
    try {
      localStorage.setItem(CONFIG.RT_INTERVAL_KEY, String(intervalMs));
    } catch {
      // Private browsing or a full quota — the interval still applies this session.
    }
    this.poller?.setIntervalMs(intervalMs);
    this.emitChange();
  }

  private stopPoller(): void {
    this.poller?.stop();
    this.poller = null;
    this.endFirstRound();
    this.rtCounts = { vehicles: 0, tripUpdates: 0, alerts: 0 };
    this.vehicles = new Map();
    this.alerts = new Map();
    this.tripUpdates = [];
    this.rtStops = new Map();
    this.rtShapes = new Map();
    this.tripModifications = new Map();
    this.dispatchEvent(
      new CustomEvent<RtExtras>('extras', {
        detail: { stops: [], shapes: [], tripModifications: [] },
      })
    );
  }

  /** The simulation stops with the schedule it reads. */
  protected releaseSchedule(): void {
    this.stopSimulation();
    super.releaseSchedule();
  }

  private stopSimulation(): void {
    if (!this.simTimer) {
      return;
    }
    clearInterval(this.simTimer);
    this.simTimer = null;
    this.endFirstRound();
    this.scheduledRunning = null;
    this.rtCounts.vehicles = 0;
    this.vehicles = new Map();
    console.log('[FeedSession] scheduled vehicles stopped');
  }

  /**
   * Recompute scheduled vehicle positions every `SCHEDULED_TICK_MS` and apply
   * them as the session's vehicles. A tick still in flight skips the next
   * one; a failed tick stops the simulation.
   */
  private startSimulation(): void {
    this.stopSimulation();
    const feed = this.scheduledFeed;
    if (!feed) {
      throw new Error('[FeedSession] no schedule to simulate');
    }
    this.beginFirstRound(['vehicles']);
    let busy = false;
    const tick = (): void => {
      if (busy) {
        return;
      }
      busy = true;
      const live = () => this.simTimer === timer && this.scheduledFeed === feed;
      feed
        .scheduledVehicles(Date.now())
        .then(({ vehicles, running }) => {
          if (!live()) {
            return;
          }
          // Simulated vehicles carry their stop, so only the trip rows are
          // fetched; the vehicle page loads its trip's stop_times itself.
          this.withTrips(
            'vehicles',
            vehicles.map((v) => v.tripId),
            () => {
              if (!live()) {
                return;
              }
              this.scheduledRunning = running;
              this.applyVehicles(vehicles);
              this.landed('vehicles');
              this.emitChange();
            },
            { stopTimes: false }
          );
        })
        .catch((err) => {
          if (!live()) {
            return;
          }
          console.error('[FeedSession] scheduled vehicles failed', err);
          this.stopSimulation();
          this.dispatchEvent(
            new CustomEvent<VehiclePosition[]>('vehicles', { detail: [] })
          );
          this.emitChange();
        })
        .finally(() => {
          busy = false;
        });
    };
    const timer = setInterval(tick, CONFIG.SCHEDULED_TICK_MS);
    this.simTimer = timer;
    console.log('[FeedSession] simulating scheduled vehicles');
    tick();
  }

  private startPoller(selection: FeedSelection): void {
    this.stopPoller();
    this.stopSimulation();

    const urls = resolvedRealtimeUrls(selection.realtime!, CONFIG.RT_BASE);
    const poller = new GTFSRealtime(urls, this.intervalMs);
    this.poller = poller;
    this.beginFirstRound(REALTIME_ENDPOINTS.filter((name) => urls[name]));

    poller.addEventListener('fetchstart', (e) => {
      const { name, prominent } = (e as CustomEvent<FetchStartDetail>).detail;
      if (prominent) {
        feedProgressIndicator.startLoading(
          `rt-${name}`,
          `Fetching ${REALTIME_ENDPOINT_LABELS[name]}…`
        );
      }
    });
    poller.addEventListener('fetchend', (e) => {
      const name = (e as CustomEvent<RealtimeEndpointName>).detail;
      feedProgressIndicator.finishLoading(`rt-${name}`);
      // A failed fetch emits no payload, so it ends that endpoint's first round.
      if (
        this.poller === poller &&
        poller.getStatus().endpoints[name].lastError !== null
      ) {
        this.landed(name);
      }
    });
    poller.addEventListener('statuschange', () => this.emitChange());

    // Each payload is applied once the scheduled trips it names are fetched.
    poller.addEventListener('vehicles', (e) => {
      const detail = (e as CustomEvent<VehiclePosition[]>).detail;
      this.withTrips(
        'vehicles',
        detail.map((v) => v.tripId),
        () => {
          if (this.poller === poller) {
            this.applyVehicles(detail);
            this.landed('vehicles');
          }
        }
      );
    });
    poller.addEventListener('tripUpdates', (e) => {
      const detail = (e as CustomEvent<TripUpdateRecord[]>).detail;
      this.withTrips(
        'tripUpdates',
        detail.map((r) => r.update.trip?.tripId),
        () => {
          if (this.poller !== poller) {
            return;
          }
          this.rtCounts.tripUpdates = detail.length;
          this.tripUpdates = detail;
          this.dispatchEvent(
            new CustomEvent<TripUpdateRecord[]>('tripUpdates', { detail })
          );
          this.landed('tripUpdates');
        }
      );
    });
    poller.addEventListener('alerts', (e) => {
      const detail = (e as CustomEvent<AlertRecord[]>).detail;
      this.withTrips('alerts', alertTripIds(detail), () => {
        if (this.poller !== poller) {
          return;
        }
        this.rtCounts.alerts = detail.length;
        this.alerts = new Map(detail.map((a) => [a.id, a]));
        this.dispatchEvent(
          new CustomEvent<AlertRecord[]>('alerts', { detail })
        );
        this.landed('alerts');
      });
    });

    // Stop, Shape and TripModifications entities need no keying, so they
    // apply at once.
    poller.addEventListener('extras', (e) => {
      const detail = (e as CustomEvent<RtExtras>).detail;
      if (this.poller !== poller) {
        return;
      }
      this.rtStops = new Map<string, RtStopRecord>(
        detail.stops.map((s) => [s.id, s])
      );
      this.rtShapes = new Map<string, RtShapeRecord>(
        detail.shapes.map((s) => [s.id, s])
      );
      this.tripModifications = new Map<string, RtTripModificationsRecord>(
        detail.tripModifications.map((m) => [m.id, m])
      );
      this.dispatchEvent(new CustomEvent<RtExtras>('extras', { detail }));
    });

    poller.start();
  }

  private applyVehicles(detail: VehiclePosition[]): void {
    this.rtCounts.vehicles = detail.length;
    this.vehicles = new Map(detail.map((v) => [v.key, v]));
    // Keys are derived to be unique, so the map must not lose anything. A
    // mismatch means the derivation collapsed two vehicles onto one key.
    if (import.meta.env.DEV && this.vehicles.size !== detail.length) {
      console.warn(
        `[FeedSession] vehicle key collision: ${detail.length} payload vehicles, ${this.vehicles.size} distinct keys`
      );
    }
    this.dispatchEvent(
      new CustomEvent<VehiclePosition[]>('vehicles', { detail })
    );
  }
}
