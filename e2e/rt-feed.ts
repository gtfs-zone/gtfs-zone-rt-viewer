/**
 * GTFS-RT payloads for the screenshot specs, built from web-common's MBTA
 * demo feed at `FIXTURE_NOW` (08:30 on its reference weekday).
 *
 * - vehicles: every trip in service at that time, placed along its shape
 *   between the stops it left and is heading to
 * - trip updates: a delay per running trip (on time, early or late, cycling;
 *   route 1 always late), and one cancelled route 1 trip that has not started
 *   yet
 * - alerts: a route 1 detour, Red Line delays, a Park Street elevator outage
 */

import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import Papa from 'papaparse';
import GtfsRealtimeBindings from 'gtfs-realtime-bindings';
import {
  FEEDS,
  FIXTURE_NOW,
  fixturePath,
  mbtaDemoManifest,
} from 'gtfs-zone-web-common/testing/helpers.js';

const { transit_realtime } = GtfsRealtimeBindings;

type Row = Record<string, string>;

export const FEATURED_ROUTE = '1';
export const SUBWAY_ROUTE = 'Red';
/** Park Street, the station with the elevator alert. */
export const FEATURED_STOP = 'place-pktrm';

/** Seconds added to a running trip, cycling by trip order. */
const DELAYS = [0, 60, 180, 0, -60, 420, 120, 0, 300];
/** Seconds added to every running route 1 trip, held up by its detour. */
const DETOUR_DELAY = 240;

export interface RtFixture {
  vehicles: Uint8Array;
  tripUpdates: Uint8Array;
  alerts: Uint8Array;
  /** vehicle.id of a late route 1 trip, for the vehicle page. */
  featuredVehicle: string;
}

interface Point {
  lat: number;
  lon: number;
}

function table(files: Record<string, Uint8Array>, name: string): Row[] {
  const text = new TextDecoder().decode(files[name]);
  const parsed = Papa.parse<Row>(text, { header: true, skipEmptyLines: true });
  if (parsed.errors.length > 0) {
    throw new Error(`[rt-feed] ${name}: ${parsed.errors[0].message}`);
  }
  return parsed.data;
}

function seconds(time: string): number {
  const [h, m, s] = time.split(':').map(Number);
  return h * 3600 + m * 60 + s;
}

/** Planar distance in degrees of latitude, scaled for longitude. */
function distance(a: Point, b: Point): number {
  const k = Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(a.lat - b.lat, (a.lon - b.lon) * k);
}

function bearing(a: Point, b: Point): number {
  const k = Math.cos((a.lat * Math.PI) / 180);
  const deg = (Math.atan2((b.lon - a.lon) * k, b.lat - a.lat) * 180) / Math.PI;
  return Math.round((deg + 360) % 360);
}

/** Index of the shape point nearest `p`, searching from `from`. */
function nearest(shape: Point[], p: Point, from: number): number {
  let best = from;
  for (let i = from; i < shape.length; i++) {
    if (distance(shape[i], p) < distance(shape[best], p)) {
      best = i;
    }
  }
  return best;
}

/**
 * The point a fraction `f` of the way from `a` to `b` along `shape`, and the
 * bearing there. Straight between the stops when the shape does not run
 * forward from one to the other.
 */
function along(
  shape: Point[] | undefined,
  a: Point,
  b: Point,
  f: number
): Point & { bearing: number } {
  const straight = {
    lat: a.lat + (b.lat - a.lat) * f,
    lon: a.lon + (b.lon - a.lon) * f,
    bearing: bearing(a, b),
  };
  if (!shape) {
    return straight;
  }
  const i = nearest(shape, a, 0);
  const j = nearest(shape, b, i);
  if (j <= i) {
    return straight;
  }
  const legs: number[] = [];
  for (let k = i; k < j; k++) {
    legs.push(distance(shape[k], shape[k + 1]));
  }
  let left = legs.reduce((sum, d) => sum + d, 0) * f;
  for (let k = 0; k < legs.length; k++) {
    if (left <= legs[k] || k === legs.length - 1) {
      const p = shape[i + k];
      const q = shape[i + k + 1];
      const g = legs[k] === 0 ? 0 : Math.min(left / legs[k], 1);
      return {
        lat: p.lat + (q.lat - p.lat) * g,
        lon: p.lon + (q.lon - p.lon) * g,
        bearing: bearing(p, q),
      };
    }
    left -= legs[k];
  }
  return straight;
}

function encode(entity: object[], timestamp: number): Uint8Array {
  const message = transit_realtime.FeedMessage.fromObject({
    header: {
      gtfsRealtimeVersion: '2.0',
      incrementality: 'FULL_DATASET',
      timestamp,
    },
    entity,
  });
  return transit_realtime.FeedMessage.encode(message).finish();
}

function translated(text: string): object {
  return { translation: [{ text, language: 'en' }] };
}

/** The three payloads; same bytes on every call. */
export function buildRtFixture(): RtFixture {
  const files: Record<string, Uint8Array> = unzipSync(
    readFileSync(fixturePath(FEEDS.mbtaDemo))
  );
  const manifest = mbtaDemoManifest();
  const serviceDate = manifest.dates.weekday;
  const services = new Set(manifest.servicesByDay.weekday);
  const now = Date.parse(FIXTURE_NOW) / 1000;
  const nowOfDay = seconds(FIXTURE_NOW.slice(11, 19));

  const stops = new Map<string, Point>(
    table(files, 'stops.txt').map((s) => [
      s.stop_id,
      { lat: Number(s.stop_lat), lon: Number(s.stop_lon) },
    ])
  );
  const trips = table(files, 'trips.txt').filter((t) =>
    services.has(t.service_id)
  );
  const tripIds = new Set(trips.map((t) => t.trip_id));
  const stopTimes = new Map<string, Row[]>();
  for (const st of table(files, 'stop_times.txt')) {
    if (tripIds.has(st.trip_id)) {
      const list = stopTimes.get(st.trip_id) ?? [];
      list.push(st);
      stopTimes.set(st.trip_id, list);
    }
  }
  for (const list of stopTimes.values()) {
    list.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
  }

  // A trip runs when its first departure is past and its last arrival is not.
  const running = trips.filter((t) => {
    const list = stopTimes.get(t.trip_id);
    return (
      list &&
      seconds(list[0].departure_time) <= nowOfDay &&
      seconds(list[list.length - 1].arrival_time) > nowOfDay
    );
  });
  running.sort((a, b) => a.trip_id.localeCompare(b.trip_id));

  const shapeIds = new Set(running.map((t) => t.shape_id));
  const shapeRows = new Map<string, Row[]>();
  for (const pt of table(files, 'shapes.txt')) {
    if (shapeIds.has(pt.shape_id)) {
      const list = shapeRows.get(pt.shape_id) ?? [];
      list.push(pt);
      shapeRows.set(pt.shape_id, list);
    }
  }
  const shapes = new Map<string, Point[]>(
    [...shapeRows].map(([id, rows]) => [
      id,
      rows
        .sort(
          (a, b) => Number(a.shape_pt_sequence) - Number(b.shape_pt_sequence)
        )
        .map((r) => ({
          lat: Number(r.shape_pt_lat),
          lon: Number(r.shape_pt_lon),
        })),
    ])
  );

  const vehicles: object[] = [];
  const tripUpdates: object[] = [];
  let featuredVehicle = '';

  running.forEach((trip, n) => {
    const list = stopTimes.get(trip.trip_id)!;
    const next = list.findIndex((st) => seconds(st.arrival_time) > nowOfDay);
    const from = list[next - 1];
    const to = list[next];
    const a = stops.get(from.stop_id)!;
    const b = stops.get(to.stop_id)!;
    const leave = seconds(from.departure_time);
    const arrive = seconds(to.arrival_time);
    const f =
      arrive > leave
        ? Math.min(Math.max((nowOfDay - leave) / (arrive - leave), 0), 1)
        : 0;
    const at = along(shapes.get(trip.shape_id), a, b, f);
    const vehicleId = `y${String(n + 1).padStart(4, '0')}`;
    const delay =
      trip.route_id === FEATURED_ROUTE
        ? DETOUR_DELAY
        : DELAYS[n % DELAYS.length];
    if (!featuredVehicle && trip.route_id === FEATURED_ROUTE) {
      featuredVehicle = vehicleId;
    }
    const descriptor = {
      tripId: trip.trip_id,
      routeId: trip.route_id,
      directionId: Number(trip.direction_id),
      startDate: serviceDate,
      scheduleRelationship: 'SCHEDULED',
    };

    vehicles.push({
      id: `vp-${vehicleId}`,
      vehicle: {
        trip: descriptor,
        vehicle: { id: vehicleId, label: String(n + 1) },
        position: {
          latitude: Number(at.lat.toFixed(6)),
          longitude: Number(at.lon.toFixed(6)),
          bearing: at.bearing,
        },
        currentStopSequence: Number(to.stop_sequence),
        stopId: to.stop_id,
        currentStatus: 'IN_TRANSIT_TO',
        timestamp: now,
      },
    });

    tripUpdates.push({
      id: `tu-${trip.trip_id}`,
      tripUpdate: {
        trip: descriptor,
        vehicle: { id: vehicleId, label: String(n + 1) },
        stopTimeUpdate: list.slice(next).map((st) => ({
          stopSequence: Number(st.stop_sequence),
          stopId: st.stop_id,
          arrival: { delay },
          departure: { delay },
        })),
        timestamp: now,
        delay,
      },
    });
  });

  if (!featuredVehicle) {
    throw new Error(`[rt-feed] no route ${FEATURED_ROUTE} trip running`);
  }

  // The next route 1 trip to start, cancelled.
  const cancelled = trips
    .filter((t) => t.route_id === FEATURED_ROUTE)
    .map((t) => ({
      t,
      start: seconds(stopTimes.get(t.trip_id)![0].departure_time),
    }))
    .filter(({ start }) => start > nowOfDay)
    .sort((x, y) => x.start - y.start)[0].t;
  tripUpdates.push({
    id: `tu-${cancelled.trip_id}`,
    tripUpdate: {
      trip: {
        tripId: cancelled.trip_id,
        routeId: cancelled.route_id,
        directionId: Number(cancelled.direction_id),
        startDate: serviceDate,
        scheduleRelationship: 'CANCELED',
      },
      timestamp: now,
    },
  });

  const activePeriod = [{ start: now - 2 * 3600, end: now + 10 * 3600 }];
  const alerts = [
    {
      id: 'alert-route-1-detour',
      alert: {
        activePeriod,
        informedEntity: [{ agencyId: '1', routeId: FEATURED_ROUTE }],
        cause: 'CONSTRUCTION',
        effect: 'DETOUR',
        headerText: translated(
          'Route 1 detoured around bridge work on Massachusetts Ave'
        ),
        descriptionText: translated(
          'Buses use Charles Gate and Beacon St between Massachusetts Ave @ Newbury St and Massachusetts Ave @ Beacon St. Stops in between are not served.'
        ),
        severityLevel: 'WARNING',
      },
    },
    {
      id: 'alert-red-delays',
      alert: {
        activePeriod,
        informedEntity: [{ agencyId: '1', routeId: SUBWAY_ROUTE }],
        cause: 'TECHNICAL_PROBLEM',
        effect: 'SIGNIFICANT_DELAYS',
        headerText: translated(
          'Red Line: delays of about 10 minutes due to a signal problem'
        ),
        severityLevel: 'WARNING',
      },
    },
    {
      id: 'alert-park-elevator',
      alert: {
        activePeriod,
        informedEntity: [{ agencyId: '1', stopId: FEATURED_STOP }],
        cause: 'MAINTENANCE',
        effect: 'ACCESSIBILITY_ISSUE',
        headerText: translated(
          'Park Street elevator to the Red Line out of service'
        ),
        severityLevel: 'INFO',
      },
    },
  ];

  console.log(
    `[rt-feed] ${vehicles.length} vehicles, ${tripUpdates.length} trip updates, ${alerts.length} alerts`
  );
  return {
    vehicles: encode(vehicles, now),
    tripUpdates: encode(tripUpdates, now),
    alerts: encode(alerts, now),
    featuredVehicle,
  };
}
