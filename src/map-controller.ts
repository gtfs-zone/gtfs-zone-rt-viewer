import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { CONFIG } from './config';
import type { PageState } from './types/page-state';
import type { MapFocusTarget } from 'gtfs-zone-web-common/map/layer-manager';
import { RtMapController } from 'gtfs-zone-web-common/map/rt-map-controller';
import type {
  AlertRecord,
  RtTripModificationsRecord,
  TripUpdateRecord,
  VehiclePosition,
} from 'gtfs-zone-web-common/gtfs/rt-types';
import { modificationsForTrip } from 'gtfs-zone-web-common/gtfs/trip-modifications';
import { presentNumber } from 'gtfs-zone-web-common/gtfs/rt-types';
import { updateMatches } from 'gtfs-zone-web-common/gtfs/rt-index';
import {
  tripMatches,
  type TripLocation,
} from 'gtfs-zone-web-common/gtfs/tree-location';

export class MapController extends RtMapController<PageState> {
  /** The last poll's trip updates, read when a trip is focused. */
  private tripUpdates: () => readonly TripUpdateRecord[] = () => [];
  /** The last poll's TripModifications, read when a trip or one is focused. */
  private tripModifications: () => ReadonlyMap<
    string,
    RtTripModificationsRecord
  > = () => new Map();
  /** Looks up an alert by id, read when one is focused. */
  private alertById: (id: string) => AlertRecord | undefined = () => undefined;

  constructor() {
    super(
      {
        viewKey: CONFIG.MAP_VIEW_KEY,
        appearanceKey: CONFIG.MAP_APPEARANCE_KEY,
        workerUrl: maplibreWorkerUrl,
      },
      { type: 'home' }
    );
  }

  protected targetState(target: MapFocusTarget): PageState {
    switch (target.kind) {
      case 'stop':
        return { type: 'stop', stop_id: target.id };
      case 'route':
        return { type: 'route', route_id: target.id };
      case 'vehicle':
        return { type: 'vehicle', vehicle_key: target.id };
    }
  }

  setTripUpdateSource(source: () => readonly TripUpdateRecord[]): void {
    this.tripUpdates = source;
  }

  setAlertSource(source: (id: string) => AlertRecord | undefined): void {
    this.alertById = source;
  }

  setTripModificationsSource(
    source: () => ReadonlyMap<string, RtTripModificationsRecord>
  ): void {
    this.tripModifications = source;
  }

  /**
   * The realtime shape a trip runs on: its `trip_properties.shape_id`, else
   * the detour shape of a TripModifications that applies to it.
   */
  private tripRtShape(
    loc: TripLocation,
    record: TripUpdateRecord | undefined
  ): string | undefined {
    const drawn = (id: string | null | undefined) =>
      id && this.layers.shapeBounds(id) ? id : undefined;
    const own = drawn(record?.update.tripProperties?.shapeId);
    if (own) {
      return own;
    }
    const matches = modificationsForTrip(this.tripModifications(), {
      tripId: loc.trip_id,
      startDate: loc.start_date,
      startTime: loc.start_time,
      modifiedTrip: record?.update.trip?.modifiedTrip,
    });
    for (const match of matches) {
      const id = drawn(match.selected?.shapeId);
      if (id) {
        return id;
      }
    }
    return undefined;
  }

  /**
   * The stops a trip update names, by stop_id, else by stop_sequence on the
   * scheduled trip its descriptor names (the original, for a duplicate).
   */
  private tripStopIds(record: TripUpdateRecord): string[] {
    const tripId = record.update.trip?.tripId;
    const times = tripId ? this.feed?.stopTimesByTrip.get(tripId) : undefined;
    const ids: string[] = [];
    for (const stu of record.update.stopTimeUpdate ?? []) {
      const sequence = presentNumber(stu, 'stopSequence');
      const id =
        stu.stopId || times?.find((t) => t.stop_sequence === sequence)?.stop_id;
      if (id) {
        ids.push(id);
      }
    }
    return ids;
  }

  /**
   * The trip's vehicle when one is running it, else its route. A trip the
   * schedule lacks also lights the stops its trip update names, and a trip
   * on a realtime shape (its own or a detour's) lights that shape.
   */
  private focusTrip(loc: TripLocation): void {
    const resolve = (positions: VehiclePosition[]) =>
      positions.find((v) => tripMatches(loc, v));
    const scheduled = loc.trip_id
      ? this.feed?.findTrip(loc.trip_id, loc.route_id)
      : undefined;
    const record = this.tripUpdates().find((r) => updateMatches(loc, r));
    const stopIds = record && !scheduled ? this.tripStopIds(record) : [];
    const rtShape = this.tripRtShape(loc, record);
    if (stopIds.length || rtShape) {
      this.focusTripStops(resolve, stopIds, rtShape);
    } else if (resolve(this.positions)) {
      this.focusVehicle(resolve);
    } else if (loc.route_id) {
      this.focusRoute(loc.route_id);
    } else {
      this.focusNone();
    }
  }

  protected applyFocus(state: PageState): void {
    switch (state.type) {
      case 'home':
        this.focusHome();
        return;
      case 'alert': {
        const record = this.alertById(state.alert_id);
        if (record) {
          this.focusAlert(record.alert);
        } else {
          this.focusNone();
        }
        return;
      }
      // These pages have no geometry of their own; nothing to highlight or fly to.
      case 'schedule':
      case 'feed_info':
      case 'agency':
      case 'vehicle_positions':
      case 'trip_updates':
      case 'service_alerts':
        this.focusNone();
        return;
      case 'route':
        this.focusRoute(state.route_id);
        return;
      case 'stop':
        this.focusStop(state.stop_id);
        return;
      case 'trip':
        this.focusTrip(state);
        return;
      case 'trip_modifications': {
        const record = this.tripModifications().get(state.modifications_id);
        if (record) {
          this.focusTripModifications(record.modifications);
        } else {
          this.focusNone();
        }
        return;
      }
      case 'vehicle':
        this.focusVehicle(
          (positions) => positions.find((p) => p.key === state.vehicle_key),
          state.vehicle_key
        );
        return;
    }
  }
}
