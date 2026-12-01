/**
 * Realtime stills, one test per shot, as Argos screenshots named
 * <project>/<slug>. The schedule is web-common's MBTA demo feed, the realtime
 * payloads come from `rt-feed.ts`; basemap from web-common's pinned fixtures.
 */

import { test } from '@playwright/test';
import { screenshot } from 'gtfs-zone-web-common/testing/helpers.js';
import { openViz, rtFixture } from './viz';
import { FEATURED_ROUTE, FEATURED_STOP, SUBWAY_ROUTE } from './rt-feed';

// An MBTA-sized schedule parsed before every shot.
test.setTimeout(240_000);

test.describe('desktop', () => {
  test('01 home-overview', async ({ page }, testInfo) => {
    await openViz(page, testInfo);
    await screenshot(page, '01-home-overview');
  });

  test('02 route-red', async ({ page }, testInfo) => {
    await openViz(page, testInfo, { type: 'route', route: SUBWAY_ROUTE });
    await screenshot(page, '02-route-red');
  });

  test('03 vehicle', async ({ page }, testInfo) => {
    await openViz(page, testInfo, {
      type: 'vehicle',
      vehicle: rtFixture().featuredVehicle,
    });
    await screenshot(page, '03-vehicle');
  });

  test('04 stop-park-street', async ({ page }, testInfo) => {
    await openViz(page, testInfo, { type: 'stop', stop: FEATURED_STOP });
    await screenshot(page, '04-stop-park-street');
  });

  test('05 route-1-detour', async ({ page }, testInfo) => {
    await openViz(page, testInfo, { type: 'route', route: FEATURED_ROUTE });
    await screenshot(page, '05-route-1-detour');
  });

  test('06 service-alerts', async ({ page }, testInfo) => {
    await openViz(page, testInfo, { type: 'service_alerts' });
    await screenshot(page, '06-service-alerts');
  });
});

test.describe('mobile', () => {
  test('07 mobile-home @mobile', async ({ page }, testInfo) => {
    await openViz(page, testInfo);
    await screenshot(page, '07-mobile-home');
  });
});
