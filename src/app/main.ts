/** The start of the game: the two layers of the page, the scene, the game, the panels. */
import { Hints } from './hints';
import { CONTENT } from '../content';
import { createWorld } from '../sim';
import { mountUi } from '../ui/App';
import { createBattleView } from '../view/battleView';
import { ART_BASE, fetchArt, picturesOf } from './art';
import { GameAudio } from './audio';
import { nextTouch, startsAsTouch } from './decide';
import { devEnabled, installDevHooks } from './dev';
import { FAILED_IN_BATTLE, FAILED_TO_START, showFailure } from './failure';
import { Game } from './game';
import { loadoutFromUrl } from './loadout';
import { LANG } from '../ui/lang';
import { UI } from '../ui/strings';
import { NICK_SETTING, REPLAYS_SETTING, ReplayOutbox, ReplayRecorder, browserPost } from './replays';
import { GameStorage, openBrowserStorage } from './storage';

// The page itself in the player's language: its title, the language it declares, the name it is installed under.
document.title = UI.title;
document.documentElement.lang = LANG;
if (LANG !== 'ru') document.querySelector('link[rel="manifest"]')?.setAttribute('href', `./manifest.${LANG}.webmanifest`);

const LAND = 'greenford';
/**
 * THE SWITCH OF THE LOADOUTS for players. 'closed': a player's battle is played with the empty
 * loadout and the screen of the loadout is never shown. 'open': «В бой» opens the screen.
 * The developer's pages (`?dev=1`) are closed either way unless the address says `&loadout=1`.
 */
/**
 * Whether a player's page sends the records of its battles to the author (plan 24). On while the
 * receiver stands behind the game's address — it does now; this one word turns the sending off.
 */
const REPLAYS_FOR_PLAYERS: 'on' | 'off' = 'on';
/**
 * A build for a public static host (`npm run build:static`, VITE_STATIC=1 at build time): there is no
 * receiver of records there, and the page is one of many on that host. Such a build has no recorder
 * at all — nothing is sent, nothing kept to send, and no screen speaks of sending.
 */
const STATIC_HOST = import.meta.env.VITE_STATIC === '1';
const LOADOUTS_FOR_PLAYERS: 'open' | 'closed' = 'open';
/** How long the scene may take to come up before the player is told that the game did not start. */
const MOUNT_TIMEOUT_MS = 20_000;

/** The sounds wait for the first screen's pictures no longer than this. */
const SOUNDS_WAIT_MS = 8_000;

async function start(): Promise<void> {
  const app = document.getElementById('app');
  if (!app) throw new Error('no #app element');
  // The field and the interface are two layers side by side: a press on a panel never reaches the field.
  const stage = document.createElement('div');
  stage.id = 'stage';
  const ui = document.createElement('div');
  ui.id = 'ui';
  // The word «Загрузка…» the page came with stays on top until there is something to show in its place.
  const boot = document.getElementById('boot');
  app.prepend(stage, ui);

  // A phone or a desk: by the main pointer at first, then by what the player really presses with.
  // A laptop with a touch screen is a desk until it is touched.
  const touch = startsAsTouch({ coarse: window.matchMedia('(pointer: coarse)').matches });
  app.classList.toggle('is-touch', touch);

  // The browser is asked not to throw the saves away when it runs short of room.
  try {
    navigator.storage?.persist?.().catch(() => {});
  } catch {
    // An old browser: the saves live as long as it lets them.
  }

  const storage = new GameStorage(openBrowserStorage());
  // The scene is set up on the land of a stored battle, if there is one: it is the likeliest to be played.
  const saved = storage.savedLandId();
  const view = createBattleView(createWorld(CONTENT, saved !== null && Object.hasOwn(CONTENT.lands, saved) ? saved : LAND));
  const mounted = Promise.race([
    view.mount(stage),
    new Promise<never>((_ok, fail) => { setTimeout(() => fail(new Error('the scene did not start in time')), MOUNT_TIMEOUT_MS); }),
  ]);
  // The list of the art has its own limit of time: without it the game starts with stand-ins.
  const [art] = await Promise.all([fetchArt(), mounted]);

  // The developer may fix the seed of the battles, to see the same battle twice.
  const dev = devEnabled(window.location.search);
  const asked = dev ? Number.parseInt(new URLSearchParams(window.location.search).get('seed') ?? '', 10) : Number.NaN;
  const params = new URLSearchParams(window.location.search);
  // The developer may name the loadout of every new battle of the page in the address; a player's address is not read.
  const askedLoadout = dev ? loadoutFromUrl(window.location.search, CONTENT) : { loadout: null, problem: null };
  const sound = new GameAudio(storage);
  // The themes of a land are fetched when a battle on it begins: the engine is told which names are lands.
  sound.engine.setLands(Object.keys(CONTENT.lands));
  sound.listen(window);
  // The record of each battle goes to the author, unless the player says no. The developer's pages send nothing unless asked to.
  const sends = !STATIC_HOST && (dev ? params.get('replays') === '1' : REPLAYS_FOR_PLAYERS === 'on');
  const replays = STATIC_HOST ? null : new ReplayRecorder({
    outbox: new ReplayOutbox(openBrowserStorage(), browserPost),
    commit: __OPLOT_COMMIT__,
    enabled: () => sends && storage.setting(REPLAYS_SETTING) !== false,
    nick: () => { const n = storage.setting(NICK_SETTING); return typeof n === 'string' ? n : ''; },
    device: () => ({ w: window.innerWidth, h: window.innerHeight, touch: game.battle.touch }),
  });
  window.addEventListener('pagehide', () => replays?.pageHidden());
  // A page out of sight plays no steps: the record says when it was so.
  document.addEventListener('visibilitychange', () => replays?.mark(document.hidden ? 'hidden' : 'shown'));
  const game: Game = new Game({
    content: CONTENT,
    landId: LAND,
    stage,
    root: app,
    view,
    touch,
    storage,
    sound,
    // The developer's pages, which every browser check opens, give no lessons unless asked to.
    // A player starts on the first land; a victory on a land opens the next. The developer's pages have them all open (unless asked: `earn=1`).
    landsByVictory: !dev || params.get('earn') === '1',
    lessons: !dev || params.get('tutorial') === '1',
    // What is told once: the developer's pages tell it only when asked, and write nothing down.
    hints: new Hints(storage, { enabled: !dev || params.get('hints') === '1', write: !dev }),
    loadouts: dev ? (params.get('loadout') === '1' ? 'open' : 'closed') : LOADOUTS_FOR_PLAYERS,
    urlLoadout: askedLoadout.loadout,
    replays,
    replaysOffered: sends,
    newSeed: () => (Number.isFinite(asked) ? asked : (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) | 0),
    art: picturesOf(art, ART_BASE, () => view.artStatus().failed, (landId) => view.groundOf(landId), LAND, CONTENT),
    onCrash: (error) => showFailure(FAILED_IN_BATTLE[0], FAILED_IN_BATTLE[1], error),
  });
  if (askedLoadout.problem) game.notices.push(UI.devLoadoutRefused(askedLoadout.problem));
  window.addEventListener('pointerdown', (e) => {
    const now = nextTouch(game.battle.touch, e.pointerType);
    app.classList.toggle('is-touch', now);
    game.battle.setTouch(now);
  }, true);
  // The pictures come while the lands are on the screen; until one has come its stand-in is drawn.
  void view.loadArt(art, ART_BASE).then(() => game.artChanged());
  if (dev) installDevHooks(game, view, stage, sound);
  mountUi(ui, game);
  boot?.remove();
  // The sounds come after the first screen's own pictures, and do not hold those back on a slow line:
  // the game does not wait for them. (Nor do they wait for a picture that never comes.)
  const soundsBy = performance.now() + SOUNDS_WAIT_MS;
  const sounds = (): void => {
    if (view.artStatus().front || performance.now() >= soundsBy) void sound.engine.load();
    else setTimeout(sounds, 50);
  };
  sounds();
  // The buttons of the panels click.
  ui.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('button')) sound.ui('ui.click');
  });

  // A press on a panel must not leave the keyboard with a button: Space and Enter belong to the game.
  ui.addEventListener('pointerup', () => {
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
  });

  const fit = (): void => view.resize();
  window.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('resize', fit);
  new ResizeObserver(fit).observe(stage);
}

/**
 * The game is kept by the browser for playing without a network, once it has been opened. Not
 * while it is being developed: there the files change all the time.
 */
function keepForOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e: unknown) => {
      console.warn(`Оплот: игра не сохранена для игры без сети (${e instanceof Error ? e.message : String(e)}).`);
    });
  });
}

keepForOffline();
start().catch((error: unknown) => {
  document.getElementById('boot')?.remove();
  showFailure(FAILED_TO_START[0], FAILED_TO_START[1], error);
});
