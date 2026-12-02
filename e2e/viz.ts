/**
 * Steps for the screenshot specs, on top of the shared helpers in
 * gtfs-zone-web-common/testing: serving the MBTA demo feed and its realtime
 * payloads (`rt-feed.ts`) from a fixture host, opening the app on a link to
 * them, and waiting for the vehicles and the map.
 */

import { readFileSync } from 'node:fs';
import { expect, type Page, type TestInfo } from '@playwright/test';
import {
  FEEDS,
  fixturePath,
  preparePage,
  waitForMapIdle,
} from 'gtfs-zone-web-common/testing/helpers.js';
import { buildRtFixture, type RtFixture } from './rt-feed';

const MAP_PATH = 'gtfsViz.mapCtrl.map';
/** web-common's vehicle marker layers (`map/layer-manager.ts`). */
const VEHICLE_LAYERS = ['vehicles-dot', 'vehicles-arrow'];
const HOST = 'https://fixtures.gtfs.zone.test';
const SCHEDULED_URL = `${HOST}/mbta-demo.zip`;
const RT_URLS = {
  rt_vp: `${HOST}/vehicles.pb`,
  rt_tu: `${HOST}/trip-updates.pb`,
  rt_al: `${HOST}/alerts.pb`,
};

/** Built once per worker; every test serves the same bytes. */
let rt: RtFixture | null = null;

export function rtFixture(): RtFixture {
  rt ??= buildRtFixture();
  return rt;
}

/** Wait for the map to come to rest, then a pause for CSS transitions. */
export async function settle(page: Page, extraMs = 800): Promise<void> {
  await waitForMapIdle(page, MAP_PATH);
  await page.waitForTimeout(extraMs);
}

/** Serve the schedule and the three realtime payloads from `HOST`. */
async function serveFeeds(page: Page): Promise<void> {
  const { vehicles, tripUpdates, alerts } = rtFixture();
  const bodies: Record<string, { body: Buffer; contentType: string }> = {
    [SCHEDULED_URL]: {
      body: readFileSync(fixturePath(FEEDS.mbtaDemo)),
      contentType: 'application/zip',
    },
    [RT_URLS.rt_vp]: {
      body: Buffer.from(vehicles),
      contentType: 'application/x-protobuf',
    },
    [RT_URLS.rt_tu]: {
      body: Buffer.from(tripUpdates),
      contentType: 'application/x-protobuf',
    },
    [RT_URLS.rt_al]: {
      body: Buffer.from(alerts),
      contentType: 'application/x-protobuf',
    },
  };
  await page.route(`${HOST}/**`, async (route) => {
    const url = route.request().url().split('?')[0];
    const found = bodies[url];
    if (!found) {
      throw new Error(`[viz] no fixture for ${url}`);
    }
    await route.fulfill({
      status: 200,
      contentType: found.contentType,
      headers: { 'access-control-allow-origin': '*' },
      body: found.body,
    });
  });
}

/** Wait until vehicle markers are rendered on the map, not only parsed. */
async function waitForVehiclesDrawn(page: Page): Promise<void> {
  await page.waitForFunction(
    (layers) => {
      const map = (
        window as unknown as {
          gtfsViz: {
            mapCtrl: {
              map: {
                getLayer(id: string): unknown;
                queryRenderedFeatures(o: { layers: string[] }): unknown[];
              } | null;
            };
          };
        }
      ).gtfsViz.mapCtrl.map;
      const present = layers.filter((id) => map?.getLayer(id));
      return (
        map !== null &&
        present.length > 0 &&
        map.queryRenderedFeatures({ layers: present }).length > 0
      );
    },
    VEHICLE_LAYERS,
    { timeout: 60_000 }
  );
}

/**
 * Open the app on a link naming the fixture feeds, focused on `params` (a
 * page's hash params, e.g. `{ type: 'route', route: '1' }`), and wait until
 * the vehicles are on the map.
 */
export async function openViz(
  page: Page,
  testInfo: TestInfo,
  params: Record<string, string> = {}
): Promise<void> {
  await preparePage(page, testInfo, { helpPages: ['welcome'] });
  await serveFeeds(page);
  const hash = new URLSearchParams({
    scheduled: SCHEDULED_URL,
    ...RT_URLS,
    cors: 'none',
    ...params,
  });
  await page.goto(`/#${hash.toString()}`);
  await expect(page.locator('#reload-feed-tip')).toBeVisible({
    timeout: 120_000,
  });
  await page.waitForFunction(
    () =>
      (
        window as unknown as {
          gtfsViz: { session: { rtCounts: { vehicles: number } } };
        }
      ).gtfsViz.session.rtCounts.vehicles > 0,
    undefined,
    { timeout: 60_000 }
  );
  await waitForVehiclesDrawn(page);
  await settle(page, 1500);
}
