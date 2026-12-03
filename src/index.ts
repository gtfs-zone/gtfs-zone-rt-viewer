// Mounts the shell markup; must stay the first import.
import './shell';
import { CONFIG } from './config';
import {
  renderAutoZoomControl,
  syncAutoZoomControl,
  wireAutoZoomControl,
} from 'gtfs-zone-web-common/map/auto-zoom';
import { MapController } from './map-controller';
import type { GTFSScheduled } from 'gtfs-zone-web-common/gtfs/scheduled';
import type {
  AlertRecord,
  RtExtras,
  VehiclePosition,
} from 'gtfs-zone-web-common/gtfs/rt-types';
import {
  setHelpPages,
  showHelpPageOnce,
} from 'gtfs-zone-web-common/ui/help-modal';
import { showRoutedHelpModal } from 'gtfs-zone-web-common/ui/routed-help';
import {
  HELP_GROUP_ORDER,
  setHelpRuntimeData,
} from 'gtfs-zone-web-common/ui/help-pages';
import { HELP_PAGES } from './modules/help-pages';
import {
  KeyboardShortcuts,
  describeShortcuts,
} from 'gtfs-zone-web-common/ui/keyboard-shortcuts';
import { viewerShortcuts } from './modules/shortcut-list';
import { createModalRouter } from 'gtfs-zone-web-common/ui/modal-router';
import { initFieldTooltipPortal } from 'gtfs-zone-web-common/util/tooltip-position';
import type {
  LinkedOffer,
  LoadModalResult,
} from 'gtfs-zone-web-common/ui/load-modal';
import { showLoadModal } from 'gtfs-zone-web-common/ui/load-modal';
import { notify } from 'gtfs-zone-web-common/ui/notification-system';
import { LoadCancelledError } from 'gtfs-zone-web-common/gtfs/feed-download';
import {
  PanelResizer,
  restorePanelWidth,
} from 'gtfs-zone-web-common/ui/panel-resizer';
import { BottomSheetController } from 'gtfs-zone-web-common/ui/bottom-sheet';
import { ThemeController } from 'gtfs-zone-web-common/ui/theme-controller';
import { DOCK_ICONS, NAVBAR_ACTIONS } from './modules/navbar-action-list';
import {
  renderDockIcons,
  renderNavbarActions,
} from 'gtfs-zone-web-common/ui/navbar-actions';
import type { FeedSelection } from 'gtfs-zone-web-common/gtfs/feed-selection';
import {
  describeSelection,
  hasAnyRealtimeUrl,
} from 'gtfs-zone-web-common/gtfs/feed-selection';
import { FeedSession } from './modules/feed-session';
import { AppState } from './modules/app-state';
import { PanelRenderer } from './modules/panel-renderer';
import { pageTitle } from 'gtfs-zone-web-common/ui/breadcrumb-trail';
import { RtIndex } from 'gtfs-zone-web-common/gtfs/rt-index';
import { isActiveNow } from 'gtfs-zone-web-common/gtfs/alerts';
import { HOME_ACTIONS } from './modules/home-page';
import { alertLabel } from './modules/breadcrumbs';
import { SearchController } from 'gtfs-zone-web-common/ui/search-controller';
import { searchPlaces } from 'gtfs-zone-web-common/map/place-search';
import type { PlacePayload } from 'gtfs-zone-web-common/map/place-search';
import { buildSearchGroups } from './modules/search-entries';
import type { ModalState, PageState } from './types/page-state';
import { t } from './i18n/messages';

// ─── Shell ────────────────────────────────────────────────────────────────────

// The navbar row and the dock draw from one list, so the same action cannot
// show two different glyphs. The render replaces the container's contents, so
// every navbar listener below binds after this call.
renderNavbarActions(document.getElementById('navbar-actions')!, NAVBAR_ACTIONS);
renderDockIcons(DOCK_ICONS);

const appContainer = document.querySelector<HTMLElement>('.app-container')!;
restorePanelWidth(appContainer);

notify.initialize();
// Delegated document listeners for `.field-tooltip-trigger`, which the load
// modal's CORS note is the first thing here to render.
initFieldTooltipPortal();
const themeController = new ThemeController();
themeController.initialize();

const mapCtrl = new MapController();
// Without WebGL the map cannot start. The rest of the app still boots, so the
// guide, the panel, and the load modal stay usable.
try {
  mapCtrl.initialize('map');
} catch (e) {
  console.error('[map] failed to initialize:', e);
  document.getElementById('map')!.innerHTML =
    `<div class="h-full flex items-center justify-center p-6 text-center text-sm opacity-70">${t('app.noWebgl')}</div>`;
}
// The map accent comes from the theme palette, so it has to be repainted
// whenever the theme switches.
themeController.onThemeChange(() => mapCtrl.refreshAccentColor());

new PanelResizer(appContainer, mapCtrl);

// The auto-zoom toggle. Rendered before it is wired, since the render replaces
// the mount point's contents.
document.getElementById('auto-zoom-mount')!.innerHTML = renderAutoZoomControl();
syncAutoZoomControl(mapCtrl.isAutoZoomEnabled());
wireAutoZoomControl(mapCtrl.getAutoZoom());

const rightPanel = document.getElementById('right-panel')!;
// The dock is the mobile-only nav. Browse snaps the sheet open over the map;
// Alerts opens the Service alerts page, Help its modal.
const bottomSheet = new BottomSheetController(rightPanel, [
  { id: 'dock-browse' },
  {
    id: 'dock-alerts',
    snap: null,
    onSelect: () => appState.setFocus({ type: 'service_alerts' }),
  },
  {
    id: 'dock-help',
    snap: null,
    onSelect: () => appState.openModal({ type: 'help' }),
  },
]);
// On mobile the sheet sits over the map, so the camera has to hold the focused
// feature above it rather than centring it under the sheet.
bottomSheet.onSnapChange((covered) => mapCtrl.setBottomPadding(covered));

// ─── Feed session ─────────────────────────────────────────────────────────────
const session = new FeedSession();
mapCtrl.setTripUpdateSource(() => session.tripUpdates);
mapCtrl.setTripModificationsSource(() => session.tripModifications);
mapCtrl.setAlertSource((id) => session.alerts.get(id));
// The screenshot specs in e2e/ wait on this map and session.
(window as unknown as { gtfsViz: unknown }).gtfsViz = { mapCtrl, session };

session.addEventListener('scheduleloaded', (e) => {
  const scheduled = (e as CustomEvent<GTFSScheduled | null>).detail;
  if (scheduled) {
    // `loadScheduledFeed` replaces the previous feed's data in place — no
    // explicit clear, which would only cost an extra empty repaint.
    mapCtrl.loadScheduledFeed(scheduled);
  } else {
    // A load without a schedule has no feed extent, so the map frames the
    // first vehicles drawn instead.
    mapCtrl.clearScheduledFeed();
    mapCtrl.fitVehiclesOnce();
  }
  // Blank the vehicles layer for the new feed: `startPoller` resets the
  // session's vehicle map, but if the first poll on the new feed fails the old
  // feed's markers would otherwise linger on the map.
  mapCtrl.clearVehicles();
});
session.addEventListener('vehicles', (e) => {
  const index = new RtIndex(session);
  mapCtrl.setVehicleDelaySource((v) => index.delayForVehicle(v));
  mapCtrl.showVehicles((e as CustomEvent<VehiclePosition[]>).detail);
});
session.addEventListener('extras', (e) => {
  mapCtrl.showRealtimeExtras((e as CustomEvent<RtExtras>).detail);
});
session.addEventListener('alerts', (e) => {
  const records = (e as CustomEvent<AlertRecord[]>).detail;
  renderAlertBadges(records);
  mapCtrl.showStopAlerts(records);
  // An alert page opened before its alert arrived (a link) frames it now.
  if (unframedAlert && session.alerts.has(unframedAlert.alert_id)) {
    mapCtrl.focus(unframedAlert);
    unframedAlert = null;
  }
});

/** The focused alert page whose alert the map has not seen yet. */
let unframedAlert: Extract<PageState, { type: 'alert' }> | null = null;

/**
 * The navbar and dock badges count only alerts active now: a feed routinely
 * carries next month's alerts, and counting them makes the badge useless.
 */
function renderAlertBadges(records: AlertRecord[]): void {
  const active = records.filter((r) => isActiveNow(r.alert)).length;
  for (const id of ['alerts-badge', 'dock-alerts-badge']) {
    const badge = document.getElementById(id);
    if (!badge) {
      continue;
    }
    badge.textContent = active === 0 ? '' : String(active);
    badge.classList.toggle('hidden', active === 0);
  }
}

// ─── Focus state ──────────────────────────────────────────────────────────────
const panelContent = document.getElementById('panel-content')!;
const panelRenderer = new PanelRenderer(panelContent, session, {
  navigate: (state) => appState.setFocus(state),
  href: (state) => appState.hrefFor(state),
  hoverStop: (stopId) => mapCtrl.hoverStop(stopId),
  action: (action, arg) => runPanelAction(action, arg),
  mapIssues: () => mapCtrl.issues,
});

/** Home's buttons. */
function runPanelAction(action: string, arg: string): void {
  switch (action) {
    case HOME_ACTIONS.openLoad:
      void openLoadModal();
      return;
    case HOME_ACTIONS.copyLink:
      void navigator.clipboard
        .writeText(appState.shareableUrl())
        .then(() => notify.success(t('status.copied')))
        .catch(() => notify.error(t('status.copyFailed')));
      return;
    case HOME_ACTIONS.interval:
      session.setPollIntervalMs(Number(arg));
      renderIntervalMenu();
      return;
  }
}
panelRenderer.initialize();

/** The tab title, set on navigation only — the panel re-renders every poll. */
const DEFAULT_TITLE = t('app.title');
document.title = DEFAULT_TITLE;
function setDocumentTitle(state: PageState): void {
  // The breadcrumb trail truncates its labels to keep crumbs compact, but an
  // alert's full header text is more useful in a tab title than a crumb, so
  // the title is built from the untruncated label instead of the trail.
  if (state.type === 'alert') {
    document.title = t('app.alertTitle', {
      label: alertLabel(session, state.alert_id),
    });
    return;
  }
  document.title =
    state.type === 'home'
      ? DEFAULT_TITLE
      : pageTitle(appState.breadcrumbs, 'viz.rt.gtfs.zone');
}

const appState = new AppState(session, {
  onStateChange: (state) => modalRouter.sync(state),
  onFocusChange: (state) => {
    setDocumentTitle(state);
    panelRenderer.show(state, appState.breadcrumbs);
    if (state.type === 'home') {
      bottomSheet.close();
    } else {
      bottomSheet.open('half');
    }
    // After the sheet moves, so the camera knows how much of the map is covered.
    mapCtrl.focus(state);
    unframedAlert =
      state.type === 'alert' && !session.alerts.has(state.alert_id)
        ? state
        : null;
  },
});

// ─── Modals ───────────────────────────────────────────────────────────────────
// Help lives in the hash, so the router is what opens and closes it: every other path — a button, the dock, a shortcut, Escape,
// the back button — goes through a page state rather than calling `showModal`.
const modalRouter = createModalRouter<ModalState>(appState.pages);
modalRouter.register('help', (modal) =>
  showRoutedHelpModal(appState.pages, modal.page)
);

// ─── Map search ───────────────────────────────────────────────────────────────
// Selecting a feed object is the same event as clicking it on the map; a place
// only moves the map.
const searchController = new SearchController<PageState | PlacePayload>({
  getGroups: () => buildSearchGroups(session),
  getRemoteEntries: (query, signal) =>
    searchPlaces(query, mapCtrl.getCenter(), signal),
  onSelect: (payload) => {
    if ('kind' in payload) {
      mapCtrl.focusPlace(payload);
    } else {
      appState.setFocus(payload);
    }
  },
});
searchController.initialize();

// Clicking a stop, route, or vehicle on the map focuses it in the panel; the
// reverse direction runs through onFocusChange above.
mapCtrl.onSelect = (state) => appState.setFocus(state);
// A click that hits no feature returns to home, clearing the spotlight, hiding
// the panel, and closing the bottom sheet — all wired through onFocusChange.
mapCtrl.onEmptySelect = () => appState.clearFocus();

// The reload button and the refresh-rate picker only mean anything once there
// is a feed to act on.
const reloadBtn = document.getElementById(
  'reload-feed-btn'
) as HTMLButtonElement;
const intervalDropdown = document.getElementById('rt-interval-dropdown')!;
const editBtn = document.getElementById('edit-feed-btn') as HTMLAnchorElement;
// Hiding the tooltip wrapper rather than the control keeps an empty tooltip out
// of the row; the action list itself carries no hidden state.
const reloadWrap = document.getElementById('reload-feed-tip')!;
const editWrap = document.getElementById('edit-feed-tip')!;
reloadWrap.classList.add('hidden');
editWrap.classList.add('hidden');
function showFeedControls(): void {
  reloadWrap.classList.remove('hidden');
  // The refresh rate is the poller's; a schedule-only feed has none.
  intervalDropdown.classList.toggle(
    'hidden',
    !hasAnyRealtimeUrl(session.selection?.realtime ?? null)
  );
  // The editor link only works from a URL-backed scheduled feed — file uploads
  // have no URL to hand off — so it stays hidden otherwise. A
  // `…/outer.zip#inner.zip` URL is handed over whole and will fail there:
  // gtfs-zone-editor does not understand the fragment. Left deliberately, because
  // an editor link that visibly fails is clearer than one that silently opens
  // the wrong dataset.
  const scheduledSrc = session.selection?.scheduled;
  if (scheduledSrc?.kind === 'url' && scheduledSrc.url) {
    editBtn.href = `${CONFIG.EDITOR_BASE}/#load=${encodeURIComponent(scheduledSrc.url)}`;
    editWrap.classList.remove('hidden');
  } else {
    editWrap.classList.add('hidden');
  }
}

/** The link's feed, as the card that says what it asked for. */
function linkedOffer(selection: FeedSelection): LinkedOffer {
  const scheduled = selection.scheduled;
  const rt = selection.realtime;
  return {
    label: describeSelection(selection),
    scheduledUrl: scheduled?.kind === 'url' ? scheduled.url : undefined,
    vehiclesUrl: rt?.vehiclesUrl,
    tripUpdatesUrl: rt?.tripUpdatesUrl,
    alertsUrl: rt?.alertsUrl,
    // Only worth offering when there is a proxy left to turn on.
    canRetryWithCors:
      (scheduled?.kind === 'url' && !scheduled.useCors) ||
      Boolean(rt && !rt.useCors),
  };
}

/**
 * A link loads straight to the map; anything else opens the load modal.
 *
 * "Anything else" is an empty hash, a link naming half a session, or a link
 * whose feed would not load. The last two keep the link: the modal opens seeded
 * with its URLs, with a card printing them and a notice saying what went wrong,
 * so the way forward is one click rather than a retype. Dismissing it is still
 * allowed: the empty Home page is the fallback.
 */
async function boot(): Promise<void> {
  const req = appState.bootRequest();
  let notice: string | null;

  if (req.selection && req.complete) {
    const failure = await loadFeed(req.selection);
    if (!failure) {
      console.log('[boot] hash selection loaded');
      showFeedControls();
      await appState.finishBoot(req.pending);
      return;
    }
    console.log('[boot] hash selection failed:', failure);
    notice = failure;
  } else {
    notice = req.problem;
  }
  appState.bootEmpty();

  // Only a boot that ends at the load modal shows the welcome: a link that
  // loaded, or one naming a modal, already says what the visitor wants.
  if (!req.pending.modal) {
    await showHelpPageOnce('welcome', {
      continueLabel: t('help.welcome.start'),
    });
  }

  // The link's own offer, on the first pass only: once the user has picked
  // something else in the modal, re-offering the link that failed is noise.
  let linkedWith = req.selection ? linkedOffer(req.selection) : undefined;
  let seed = req.selection;

  // A failed load reopens the modal with the reason, until it is dismissed.
  // A stored feed that fails to restore is deleted by the cache, so it is not
  // offered again.
  for (;;) {
    const library = session.library();
    console.log(`[boot] modal opened, ${library.feeds.length} stored feeds`);
    const result = await showLoadModal(seed, {
      notice: notice ?? undefined,
      linkedWith,
      library,
      realtimeOnly: true,
      allowRealtimeOnly: true,
    });
    linkedWith = undefined;
    seed = null;

    if (!result) {
      console.log('[boot] modal dismissed');
      return;
    }
    notice = await loadModalResult(result);
    if (!notice) {
      showFeedControls();
      return;
    }
  }
}

// The viewer needs the registry before a page can open, including the welcome
// page `boot` shows.
setHelpPages(HELP_PAGES, HELP_GROUP_ORDER);

void boot();

// ─── Alerts button ────────────────────────────────────────────────────────────
document
  .getElementById('alerts-btn')!
  .addEventListener('click', () =>
    appState.setFocus({ type: 'service_alerts' })
  );

// ─── Help button ──────────────────────────────────────────────────────────────
document.getElementById('app-version')!.textContent = __APP_VERSION__;
document
  .getElementById('help-btn')!
  .addEventListener('click', () => appState.openModal({ type: 'help' }));

// ─── Keyboard shortcuts ───────────────────────────────────────────────────────
// The guide's shortcut table is built from the same list that is bound, so a
// command cannot be documented without existing.
const shortcuts = viewerShortcuts({
  openLoadModal: () => openLoadModal(),
  openGuide: () => appState.openModal({ type: 'help' }),
  clearSearch: () => searchController.clearSearch(),
});
new KeyboardShortcuts(shortcuts).initialize();
setHelpRuntimeData({
  version: __APP_VERSION__,
  shortcuts: describeShortcuts(shortcuts),
});

// ─── Load ─────────────────────────────────────────────────────────────────────
/**
 * The one place a selection is loaded and a failed load is reported.
 *
 * Returns the reason it failed, or null when the feed is now loaded, so boot can
 * put that reason in front of the user instead of only in a toast.
 */
async function loadFeed(
  selection: FeedSelection,
  storedId?: string
): Promise<string | null> {
  const label = describeSelection(selection);
  try {
    await session.load(selection, storedId);
    notify.success(
      session.scheduleRestored
        ? t('load.restored', { label })
        : t('load.loaded', { label })
    );
    if (session.storeError) {
      notify.error(session.storeError);
    }
    return null;
  } catch (err) {
    if (err instanceof LoadCancelledError) {
      notify.info(t('load.cancelled'));
      return t('load.cancelledNotice');
    }
    console.error('Load failed:', err);
    const reason = err instanceof Error ? err.message : String(err);
    notify.error(t('load.failed', { label, reason }));
    return t('load.failedNotice', { label, reason });
  }
}

/** Load what the modal closed with; the reason it failed, or null. */
async function loadModalResult(
  result: NonNullable<LoadModalResult>
): Promise<string | null> {
  if (result.kind === 'offer') {
    throw new Error(`[load] unexpected app offer ${result.id}; viz lists none`);
  }
  if (result.kind !== 'stored') {
    return loadFeed(result.selection);
  }
  const selection = session.storedSelection(result.id);
  if (!selection) {
    console.warn(`[load] stored feed ${result.id} is gone`);
    return t('load.storedGone');
  }
  return loadFeed(selection, result.id);
}

/**
 * Seeded from the current selection, which is what makes reopening the modal
 * the way to edit a loaded feed — the right panel has no editors of its own.
 *
 * Not hash-routed: the modal is a transient editor of the feed selection, and
 * the selection it produces is already in the hash on its own.
 */
async function openLoadModal(): Promise<void> {
  const result = await showLoadModal(session.selection, {
    library: session.library(),
    realtimeOnly: true,
    allowRealtimeOnly: true,
  });
  if (result && !(await loadModalResult(result))) {
    showFeedControls();
  }
}

document
  .getElementById('load-btn')!
  .addEventListener('click', () => void openLoadModal());

// ─── Reload feed button ───────────────────────────────────────────────────────
// A full reload — the schedule is re-downloaded and the poller replaced —
// so it is disabled while one is in flight rather than stacking two loads.
reloadBtn.addEventListener('click', async () => {
  (document.activeElement as HTMLElement | null)?.blur();
  if (!session.selection) {
    return;
  }
  const label = describeSelection(session.selection);
  reloadBtn.disabled = true;
  try {
    await session.reload();
    notify.success(
      session.scheduleRestored
        ? t('load.reloadedUnchanged', { label })
        : t('load.reloaded', { label })
    );
    if (session.storeError) {
      notify.error(session.storeError);
    }
  } catch (err) {
    if (err instanceof LoadCancelledError) {
      notify.info(t('load.cancelled'));
      return;
    }
    console.error('Reload failed:', err);
    notify.error(
      t('load.reloadFailed', {
        label,
        reason: err instanceof Error ? err.message : String(err),
      })
    );
  } finally {
    reloadBtn.disabled = false;
  }
});

// ─── Realtime refresh rate ────────────────────────────────────────────────────
const intervalMenu = document.getElementById('rt-interval-menu')!;
const intervalLabel = document.getElementById('rt-interval-label')!;

function renderIntervalMenu(): void {
  const current = session.pollIntervalMs;
  intervalLabel.textContent = t('shell.seconds', { n: current / 1000 });
  intervalMenu.innerHTML = CONFIG.RT_INTERVAL_OPTIONS_MS.map(
    (ms) =>
      `<li><a data-rt-interval="${ms}" class="${ms === current ? 'menu-active' : ''}">${t('shell.seconds', { n: ms / 1000 })}</a></li>`
  ).join('');
}

intervalMenu.addEventListener('click', (e) => {
  const item = (e.target as HTMLElement).closest<HTMLElement>(
    '[data-rt-interval]'
  );
  if (!item) {
    return;
  }
  (document.activeElement as HTMLElement | null)?.blur();
  session.setPollIntervalMs(Number(item.dataset.rtInterval));
  renderIntervalMenu();
});

renderIntervalMenu();
