/**
 * The battle on the screen. `BattleView` is what the rest of the game knows; `createBattleView`
 * makes the one that draws with Phaser. The view never changes the battle: it is handed the state
 * after the latest step and draws it.
 */
import Phaser from 'phaser';
import { viewNow } from './clock';
import { shotOf,
  CASTLE_SPOT, KING_ID, TICKS_PER_SECOND, allowedVariants, kindsOf, offersAt, buildingAt, buildingAura, footprintOf, isStanding, kingAbility, kingOf, kingWeapon, maxHp, price, repairCost, scout, soldiersOf,
  type BuildingKind, type BuildingState, type GameEvent, type GameState, type Rect, type World,
} from '../sim';
import {
  CELL_H, CELL_W, CameraRig, pixelRatio, normalScale, type CameraControl, type Insets, type Point, type Viewport,
} from './camera';
import {
  BATTLE_TIER, NO_ART, artOrder, artScale, artUrl, frameAt, groundFiles, walkAdvance, groundOf, levelFactors, mirrored, placementOf, shootKey, strikeKey, walkKey, type Art, type ArtTier, type SpriteEntry,
} from './art';
import { FALL_TURN, fallPose, recoilAt } from './fall';
import { activeMods, type ActiveMod } from '../sim/mods/active';
import { ARC_CELLS, CATCH_MS, DRIP_MS, FLIGHT_MS, PUDDLE_MS, RUN_MS, SPLASH_MS, TarShow, igniters, paintTarFlame, paintTarGlob, paintTarPuddle, paintTarSplash } from './tar';
import { bannerReach, frenzyLook, has as hasPerk, mending, returning, trophiesEarned } from './perkSigns';
import { faceTo, facing, kingFacing, nearestOn, newFace, type FaceMemory, type FacePoint } from './facing';
import { STEP_MS, paceOf, sheetFrame, startOnEvent, startOnState, type Pace } from './strike';
import { Atmosphere, type AirFrame, type Light } from './atmosphere';
import { GROUND_MARGIN, groundSize, outerTiles, paintGround, roadsOut } from './ground';
import { DAY_LIGHT, flicker, lightAt, stepNight, sunrise, type Quality } from './mood';
import { edgeBox, edgeMarks, inBox, stackPlates, toEdge, type EdgeBox, type PlateBox } from './threats';
import {
  badgeSize, baseVariant, borrowedSpriteKeys, brokenWallSource, buildingBox, buildingLook, buildingSpriteKeys, paintBadge, paintBrokenWall, type BadgeMark, paintBuilding, variantBadge,
  baseKind, paintRuin, paintSpot, paintUnit, pickSprite, ruinBox, spotBox, unitBox, unitLook, unitSpriteKeys, type FigureBox,
} from './sprites';

/** Where everything that moves stood before the latest step, by id. Whatever is not here is drawn where it is now. */
export interface PrevPositions {
  units: ReadonlyMap<number, Point>;
  projectiles: ReadonlyMap<number, Point>;
}

/** How the loading of the art went: for the developer's panel and the checks. */
export interface ArtStatus {
  /** Pictures in the list, how many of them are on the field, and the names of those that would not load. */
  total: number;
  loaded: number;
  failed: string[];
  /** Whether the ground is the painted one, and which file it came from. */
  ground: string | null;
  /** True once every picture has either loaded or failed. */
  settled: boolean;
  /** True once the first screen has its pictures: the ground of the land and the castle of the title. The rest is sent for after it. */
  front: boolean;
  /** What a battle on the land of the scene cannot begin without: how much of it has come (or failed), of how much. */
  battle: { ready: boolean; done: number; total: number };
}

export interface BattleView {
  /** How many things the scene holds now: for a check that a long battle leaves nothing behind. */
  census(): Record<string, number>;
  mount(parent: HTMLElement): Promise<void>;
  /**
   * Takes the list of the art and loads its pictures from `base` (the folder of the list). Until a
   * picture has come, and for good when it does not come, its stand-in is drawn. Resolves when all
   * have settled.
   */
  loadArt(art: Art, base: string): Promise<ArtStatus>;
  /** A battle is about to be shown: what it needs is sent for at once, ahead of everything else. */
  hurryArt(): void;
  artStatus(): ArtStatus;
  /** How much of the air is drawn: all of it, or only what a slow machine can afford. */
  setQuality(quality: Quality): void;
  /** The view owns the clock of frames: the handler is called once per frame, before drawing, with the time since the last one. */
  onFrame(handler: ((dtMs: number) => void) | null): void;
  /** Draw a frame: the state after the latest step, where things stood before it, and the share of the way to the next step (0…1). */
  render(state: GameState, world: World, prev: PrevPositions, alpha: number): void;
  /** What happened on the steps since the last call: for flashes, numbers of income, dust. */
  onEvents(events: readonly GameEvent[]): void;
  /** The video card lost the picture (true), or gave it back (false). The engine makes its own resources again. */
  onContext(handler: ((lost: boolean) => void) | null): void;
  /** What a figure shows now: for the browser check. */
  figureStatus(unitId: number): { sheet: 'strike' | 'walk' | 'still'; frame: number; /** Frames its walk has moved on since it set off, parts of a frame counted. */ walked: number } | null;
  /** The engine's renderer: for the browser check, which takes the picture away to see it come back. */
  readonly renderer: unknown;
  readonly camera: CameraControl;
  /** Squads to mark on the field, by the spot ids of their barracks. */
  setSelection(squads: readonly string[]): void;
  /** The spot under the pointer and the spot whose card is open. */
  setHover(spotId: string | null): void;
  /** The squad under the pointer, by the spot of its house: its men are outlined. Null: none. */
  setHoverSquad(spotId: string | null): void;
  /** The hands of every blade are shown (the notes over the field are on), not of the pointed squads alone. */
  setShowHands(on: boolean): void;
  /** The tar as it is on the screen now: globs in the air, puddles, bursts, footprints, small flames at feet, figures dark with tar, cauldrons aglow; the throws and landings since the night began; how many pictures of the tar are drawn with fire in them (none where the tar does not burn), how many enemies a stone of fire has alight now and has set alight in all, the flashes of fire running between them now and in all, the stones of fire in the air; which towers' cauldrons are at work, with how many in their tar and alight. For the checks. */
  /** The engines at their shot this frame and the stones still unseen on their arms: for the browser check. */
  readonly engineShown: { engines: readonly { spotId: string; frame: number; release: number; frames: number }[]; waiting: number };
  readonly tarShown: { globs: number; puddles: number; splashes: number; prints: number; flames: number; dark: number; glows: number; thrown: number; landed: number; towers: { spotId: string; active: boolean; tarred: number; burning: number; fire: boolean }[]; art: boolean; fiery: number; alight: number; caught: number; runs: number; ran: number; fireStones: number; fireTowers: number; cold: boolean };
  /** The ways of those that fly tonight drawn over the land by day, as dashed lines: by gate, from where to where in cells. For the checks. */
  readonly flightsShown: readonly { gateId: string; from: { x: number; y: number }; to: { x: number; y: number }; pointed: boolean }[];
  /** For a check that measures what the tar's picture costs: without it the tower is drawn as it was before, an aura and no more. */
  setTarShown(on: boolean): void;
  /** The mark an empty spot wears, as it was last drawn; null for a spot that wears none now. For the checks. */
  spotMarkOf(spotId: string): string | null;
  /** The holding as it is drawn now: who is held, by how many tethers, how strongly, how long its longest tether is in cells; and the pips of hands shown. For the checks. */
  readonly holdsShown: readonly { enemy: number; hands: number; strong: boolean; reach: number }[];
  readonly handsShown: readonly { soldier: number; hands: number; used: number }[];
  /** The names of what may stand on the empty spots, by kind of building; `always`: at any zoom. Null: no names. */
  setSpotNames(names: Readonly<Record<string, string>> | null, always?: boolean): void;
  /** How seconds are written after a number on a gate's plate. */
  secWord: (sec: number) => string;
  setFocus(spotId: string | null): void;
  /** A place on the land the lessons point at, in cells: a pulsing frame and an arrow over it. Null takes it away. */
  setGuide(cell: { x: number; y: number; w: number; h: number } | null): void;
  /**
   * The next surge of the night, to be marked at its gates with a countdown: the step it comes on, and
   * for each gate how many come and who, in words. Null when none is to come.
   */
  setSurge(surge: SurgeMark | null): void;
  /** The colour of each gate of the land: its banner on the field and its plate at the edge of the screen are of that colour. */
  setGates(gates: readonly { gateId: string; tint: number }[]): void;
  /** Makes a gate's banner and plate beat for a moment. */
  pulseGate(gateId: string): void;
  /**
   * Another battle's world. On another land the scene is set anew in the same engine: the ground,
   * the air, the camera's limits, the figures of the spots; the pictures of the art stay loaded.
   */
  setWorld(world: World): void;
  /** How many things the scene holds: for the browser check, which looks for leaks. */
  sceneSize(): number;
  /**
   * The file of a land's painted ground for the panels: the one that loaded, null while the land on
   * the field waits for it or has none; for another land the lightest format, which the browser loads itself.
   */
  groundOf(landId: string): string | null;
  resize(): void;
  destroy(): void;
}

/** The next surge as the scene marks it. */
/** A plate laid out on the screen, in screen points. */
interface Plate extends PlateBox {
  /** Whose plate it is from frame to frame: the gate's, or that of the enemies out of sight who came through it. */
  id: string;
  /** The widths of the numbers and of the tail, in points, as their letters really are. */
  wordW: number[];
  tailW: number;
  /** At the edge of the screen, pointing to what is out of sight. */
  edge: boolean;
  tint: number;
  angle: number;
  leftward: boolean;
  shown: readonly { enemy: string; count: number }[];
  words: string[];
  tail: string;
  near: boolean;
  beat: number;
  young: boolean;
  small: boolean;
  /** A figure stands under it: it is drawn faint, so that the figure shows through. */
  faded: boolean;
}

export interface SurgeMark {
  /** Whether it is the night's first surge. */
  first: boolean;
  atTick: number;
  gates: readonly { gateId: string; count: number; enemies: readonly { enemy: string; count: number }[] }[];
}

/** The strips of the screen the panels lie over, in points: the edge of the land can be pulled out from under them. */
/** What the top of the interface takes: on a phone on its side a thin strip. */
const insetsFor = (vp: Viewport): Insets => ({ top: vp.h > 500 ? 64 : 38, right: 0, bottom: 0, left: 0 });
/** A building under attack is marked for this long after the latest blow. */
const ALARM_MS = 1600;

const MARK_KEYS = { stun: ['mark.stun'], slow: ['mark.slow'], burn: ['mark.burn'], poison: ['mark.poison'], heal: ['mark.heal'], sheep: ['mark.sheep'] } as const;
/** How long the mark of a mending stays over the one mended: a little longer than a cleric's turn would need to be seen. */
const HEALED_MS = 650;
/** The pictures of a mage's fireball, of its burst, and of the light of a mending. */
const FX_KEYS = { bolt: ['fx.fireball'], burst: ['fx.fireburst'], heal: ['fx.heal'] } as const;
/** A chain lightning: three pictures of a streak, taken in turn, each anchored at its left middle and stretched from one struck to the next; and the spark on each. */
const LIGHTNING_KEYS = [['fx.lightning'], ['fx.lightning.2'], ['fx.lightning.3']] as const;
const SPARK_KEYS = ['fx.spark'] as const;
/** How long a lightning stays in the air, and how often it changes its streak. */
const CHAIN_MS = 300;
const CHAIN_FLICKER_MS = 70;
/** The glow of a frenzy round a berserker, by its stage: none, then three pictures, each for a few stages. */
const FRENZY_KEYS = [['fx.frenzy'], ['fx.frenzy.2'], ['fx.frenzy.3']] as const;
/** One that flies is drawn this high over its place on the ground, in world points, and bobs a little. */
const FLY_UP = CELL_H * 0.8;
/** One that flew away rises and fades for this long. */
const FLY_AWAY_MS = 900;
/** Of the lights of a mending, no more than this many begin on one step: a crowd under two clerics is not a fountain. */
const HEALS_A_STEP = 4;
/** The holding: the gold of its ring and tethers, how faint the tethers of squads not looked at are, how long a hold let go fades. */
const NO_SPOTS: ReadonlySet<string> = new Set();
/** A picture of the tar with its fire put out, for tar that does not burn: multiplied by this the embers and flames in it go dark. */
const TAR_COLD = 0x4a4038;
/** One in the tar: the mark of it among a figure's tints, and the dark it is drawn with. */
const TARRED = -1;
const TAR_TINT = 0x5e4c46;
const HOLD_GOLD = 0xffd66e;
const HOLD_FAINT = 0.35;
const HOLD_FADE_MS = 380;
const DEPTH = {
  ground: -1000, water: -990, plates: -900, shadows: -850, decals: -800, shots: 100_000, air: 100_050, badges: 100_100,
  ghost: 150_000, night: 200_000, lights: 200_100, glow: 200_200, bars: 300_000, fx: 300_100, marks: 300_150, text: 300_200,
};

/** The sun stands in the upper left: shadows fall to the lower right, at this angle to the ground's line. */
const SHADOW_ANGLE = 0.44;
const LIGHT_KEY = 'ph.light';
const SHADOW_KEY = 'ph.shadow';
const RING_KEY = 'ph.ring';
/** What is added to a struck figure's colours for a moment; more when the king struck it. */
const FLASH_TINT = 0x34322a;
/** A flash is short: the painted figure is seen through it and after it. */
const FLASH_MS = 70;
const KING_FLASH_TINT = 0x5a5644;
/** A struck figure is thrown back this far, in points of the field, and comes back within this time. */
const RECOIL = 4.5;
const KING_RECOIL = 7;
const RECOIL_MS = 120;
/** Those too heavy to be thrown back by a blow, or to topple when they fall. */
const HEAVY: ReadonlySet<string> = new Set<string>(['ram', 'chief', 'brute']);
/** The fallen: how long the fall takes, how long they lie (less on the lighter picture), how long they fade. */
const FALL_MS = 300;
const LIE_MS = 4000;
const LIE_REDUCED_MS = 1500;
const FADE_MS = 600;
const FALLEN_MAX = 60;
/** The mark of the night's first pack stays this long; enemies that come within this many steps of the first are one pack. */
/** How much of a plate is seen while a figure stands under it. */
const PLATE_FADED = 0.35;
/** For how long after nightfall the plates of the first surge beat, in steps. */
const OPENING_TICKS = 150;
/** A figure without a sheet of a blow draws back this long before its blow, and its lunge lasts this long. */
const WINDUP_MS = 220;
/** A leap to an enemy and back, from the first bound to standing at home again. */
const LEAP_MS = 340;
const LUNGE_MS = 170;
/** The streak of a blow, from the one who strikes to the one struck. */
const SLASH_MS = 120;
const ALLY_SLASH = 0xfff3c4;
const ENEMY_SLASH = 0xffc9bd;
/** So many of the fallen may lie within a cell of one another; beyond that the oldest go early. */
const FALLEN_NEAR = 4;
/** A place where blows fall is a fight this long after the last of them; blows this near are one fight (cells). */
/** Cells drawn smaller than this share of their painted size count as seen from afar. */
const FAR_SCALE = 0.72;
/** A gate's mark beats this long when its row of the scouts' list is touched. */
const PULSE_MS = 1400;
const FIGHT_MS = 1800;
const FIGHT_CELLS = 3.5;
const FIGHTS_MAX = 10;
/** What a lying figure's colours are multiplied by. */
const FALLEN_TINT = 0xc9c9c2;
const FALLEN_ALPHA = 0.62;
/**
 * What a figure's colours are multiplied by in the dark, away from any fire: its own painted
 * colours, a little cooler and a little darker, and nothing more. The ground under it gets no light.
 */
const NIGHT_FIGURE = 0xc6d0f2;
/** A fire's light as bright as this, of 1, shows a figure as the day does. */
const LIT_ENOUGH = 0.55;
const GROUND_KEY = 'art.ground';
/** The pictures sent for at once: while the first screen waits for its own, and behind it. And the pause between the two, which lets the first screen be drawn. */
const ART_AT_ONCE = 6;
const ART_AT_ONCE_BEHIND = 6;
const ART_PAUSE_MS = 400;
/** How deep outside the land its painted ground is laid, in cells: deeper than any camera shows. */
const OUTER_MARGIN = 10;
/** How far a gate's road runs on out of the land before it is lost in the grass, in cells. */
const ROAD_OUT = 5;
const ALLY_RING = 0x4aa3ff;
const ENEMY_RING = 0xff5a3c;
/**
 * Units whose walk is drawn from the still picture even when the art has a strip of frames for it.
 * The shield-bearer's frames show his shield edge-on while his still picture shows its face: going
 * from one to the other looks like a jump every time he stops.
 */
const STILL_WALK: ReadonlySet<string> = new Set<string>(['shieldbearer']);
/**
 * Units whose blow or shot is drawn from a sheet of the art. One left out keeps the lunge of its
 * still picture: a sheet that looked worse in play than the lunge.
 */
const STRIKE_SHEETS: ReadonlySet<string> = new Set<string>([
  // The spearman's first sheet jumped from pose to pose and was left out for the lunge of his still
  // picture; the art drew it anew (seven frames, played straight through), and he is here again.
  'spearman', 'king', 'shieldbearer', 'marauder', 'hound', 'armored', 'chief', 'brute', 'ram', 'bowman', 'crossbowman',
  'kingbow', 'knight', 'infiltrator', 'mage', 'cleric', 'bat', 'berserker',
]);
/** Whether a mage's bolt holds the unit as a sheep. */
const isSheep = (u: { effects: readonly { kind: string }[] }): boolean => u.effects.some((e) => e.kind === 'sheep');
/** The pictures the king wears when a perk has put a bow in his hands. */
const KING_WITH_BOW = 'kingbow';
/** The pictures an enemy wears while a mage's bolt holds it as a sheep. Its kind stays what it was. */
const AS_SHEEP = 'sheep';

/** A picture as it is put on the field: a sprite of the art, or a stand-in painted here. */
interface Skin {
  /** Name of the texture. */
  key: string;
  /** World points per pixel of the texture. */
  scale: number;
  /** Size on the field, in world points. */
  w: number;
  h: number;
  ax: number;
  ay: number;
  art: boolean;
  strip: { frames: number; fps: number; cellsPerCycle?: number } | null;
  /** Of a sheet of a blow or a shot: the frame the blow lands or the shot leaves on. */
  hit: number | null;
  /** One picture for a whole footprint, however long: a broken wall. */
  whole?: boolean;
  /** The picture is borrowed from another variant: the colour of the badge that says so. */
  badge?: number;
}

interface UnitFigure {
  img: Phaser.GameObjects.Image;
  kind: string;
  side: 'ally' | 'enemy';
  still: Skin;
  walk: Skin | null;
  /** The sheet of its blow (or of its shot), and how fast it is played; null when the art has none. */
  strike: Skin | null;
  pace: Pace | null;
  /** When the sheet now playing began, by the clock of the page; null when none is playing. */
  sheetFrom: number | null;
  /** The state of the art these skins were chosen in. */
  version: number;
  /** Where the figure was drawn last, in cells. */
  x: number;
  y: number;
  /** Looks to the left. */
  left: boolean;
  /** How many frames its walk has moved on since it set off, parts of a frame counted. */
  walked: number;
  /** A lunge towards what the unit struck: until when, and which way. */
  lungeUntil: number;
  lungeX: number;
  lungeY: number;
  flashUntil: number;
  /** What the flash adds to its colours: more for a blow of the king's. */
  flashTint: number;
  /** What is added to its colours at the moment: nothing (0), the flash of a blow, the glimmer of the night. */
  tint: number;
  /** Thrown back by a blow: since when, which way (in points of the field), and how far at the most. */
  recoilAt: number;
  recoilX: number;
  recoilY: number;
  /** Which way it looks, and why: kept from frame to frame. */
  face: FaceMemory;
  /** A leap to an enemy and back: since when, and where to, in cells. */
  leapAt: number;
  leapX: number;
  leapY: number;
  /** Wears the picture of another kind: the colour of the mark that tells it apart; null when the picture is its own. */
  mark: number | null;
  /** A leaper's sheet of its blow, played at the enemy in the middle of the leap; null for the others and where the art has none. */
  lunge: Skin | null;
  /** The set of pictures it wears: its kind, or another set for the same unit. */
  worn: string;
  /** When it was last mended by a cleric, for the mark over its head. */
  healedAt: number;
  /** How high over its place on the ground it is drawn: one that flies. */
  fly: number;
}

interface BuildingFigure {
  imgs: Phaser.GameObjects.Image[];
  /** What is shown: the skin and the number of pictures. */
  sig: string;
  skin: Skin | null;
  shakeUntil: number;
  /** When it was built or raised a level: it pops out of the ground. */
  popAt: number;
}

type Effect =
  | { type: 'puff'; x: number; y: number; t0: number; dur: number; color: number; r: number }
  | { type: 'swing'; x: number; y: number; t0: number; dur: number; angle: number; r: number }
  | { type: 'burst'; x: number; y: number; t0: number; dur: number; r: number }
  | { type: 'dust'; x: number; y: number; t0: number; dur: number; w: number }
  | { type: 'dash'; x: number; y: number; t0: number; dur: number; dx: number; dy: number }
  /** A volley: arrows flying out over a cone, `r` cells long and `half` radians to each side of `angle`. */
  | { type: 'fan'; x: number; y: number; t0: number; dur: number; angle: number; half: number; r: number }
  /** A light rising where something came back or held: a soldier returned, a perk did its work. */
  | { type: 'rise'; x: number; y: number; t0: number; dur: number; r: number; color: number }
  | { type: 'slash'; x: number; y: number; t0: number; dur: number; tx: number; ty: number; color: number; w: number }
  /** A picture of the art shown for a moment: `w` by `h` world points at its fullest, growing from the share `from` of that, rising by `lift` points, fading out. `flat` lies on the ground under the figures. */
  | { type: 'pic'; x: number; y: number; t0: number; dur: number; key: string; w: number; h: number; from: number; lift: number; up: number; flat: boolean }
  /** A chain lightning: from the caster's hand through the struck in their order; `pts` are in cells, with the height over the ground of each in world points. */
  | { type: 'chain'; x: number; y: number; t0: number; dur: number; pts: { x: number; y: number; up: number }[] };

interface FloatingText {
  text: Phaser.GameObjects.Text;
  x: number;
  y: number;
  t0: number;
  dur: number;
}

/**
 * A figure whose unit is gone. One that was killed in sight drops, lies darkened for a while and
 * then fades; one that simply left (a fast-forward, a morning) fades where it stood.
 */
interface Fading {
  img: Phaser.GameObjects.Image;
  id: number;
  t0: number;
  x: number;
  y: number;
  /** Killed: it falls and lies. */
  corpse: boolean;
  /** Which way it falls: 1 to the right, -1 to the left. */
  side: number;
  /** A heavy thing does not topple: it sinks. */
  heavy: boolean;
  /** It flew away, alive: it rises and is gone, and is never a body. */
  left?: boolean;
}

/** A print the king leaves behind while he rushes. */
interface Trace {
  x: number;
  y: number;
  t0: number;
  left: boolean;
  skin: Skin;
  frame: number;
}

const wx = (cells: number): number => cells * CELL_W;
const wy = (cells: number): number => cells * CELL_H;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const hexOf = (css: string): number => Number.parseInt(css.slice(1), 16);
const artKey = (key: string): string => `art.${key}`;
const loadImage = (url: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(url));
  img.src = url;
});

class BattleScene extends Phaser.Scene {
  onCreate: (() => void) | null = null;
  onUpdate: ((dtMs: number) => void) | null = null;

  constructor() {
    super('battle');
  }

  create(): void {
    this.onCreate?.();
  }

  override update(_time: number, delta: number): void {
    this.onUpdate?.(delta);
  }
}

class PhaserBattleView implements BattleView {
  private parent: HTMLElement | null = null;
  private game: Phaser.Game | null = null;
  private readonly scene = new BattleScene();
  private readonly rig: CameraRig;
  private dpr = 1;
  private frameHandler: ((dtMs: number) => void) | null = null;
  private lastRender = 0;

  private plates!: Phaser.GameObjects.Graphics;
  private decals!: Phaser.GameObjects.Graphics;
  private shots!: Phaser.GameObjects.Graphics;
  private bars!: Phaser.GameObjects.Graphics;
  private fx!: Phaser.GameObjects.Graphics;
  private marks!: Phaser.GameObjects.Graphics;
  private readonly labels: Phaser.GameObjects.Text[] = [];
  private labelsUsed = 0;
  /** What a label shows already: writing the same text or colour again would draw the text anew. */
  private readonly labelText: string[] = [];
  private readonly labelColor: string[] = [];
  /** Pictures placed anew on every frame: badges of the spots, figures seen through a building, the king's traces. */
  private readonly stamps: Phaser.GameObjects.Image[] = [];
  private stampsUsed = 0;
  /** The same for the shadows and for the rings under the feet: each kind keeps to its own pictures. */
  private readonly shadows: Phaser.GameObjects.Image[] = [];
  private shadowsUsed = 0;
  private readonly rings: Phaser.GameObjects.Image[] = [];
  /** How much of the ring of the king's bow is shown: 1 while he stands ready to shoot, 0 on the walk. */
  private bowReady = 0;
  private spotNames: { names: Readonly<Record<string, string>>; always: boolean } | null = null;
  /** Seconds after a number on a gate's plate, in the player's language: the app says how. */
  secWord: (sec: number) => string = (sec) => `${sec} с`;
  private ringsUsed = 0;
  /** Standing buildings as they cover the field on this frame, in world points. The first `coverCount` count. */
  private readonly covers: { x0: number; x1: number; y0: number; y1: number; wall: boolean }[] = [];
  /** Figures drawn once more over the night, in their own colours. */
  private readonly nightFigs: Phaser.GameObjects.Image[] = [];
  private nightFigsUsed = 0;
  private coverCount = 0;
  /** Lists filled anew on every frame; their objects are kept from frame to frame. */
  private readonly seen = new Set<number>();
  private readonly chosen = new Set<number>();
  /** The squad under the pointer, and its men on this frame. */
  private hoverSquad: string | null = null;
  private showHands = false;
  /** The holding drawn on the last frame, by enemy: where it and its blades stood — to fade when it is let go. */
  private heldLast = new Map<number, { x: number; y: number; from: { x: number; y: number }[] }>();
  private letGo: { x: number; y: number; from: { x: number; y: number }[]; t0: number }[] = [];
  private holdsNow: { enemy: number; hands: number; strong: boolean; reach: number }[] = [];
  private handsNow: { soldier: number; hands: number; used: number }[] = [];
  private readonly pointed = new Set<number>();
  private readonly liveShots = new Set<number>();
  private readonly at: Point = { x: 0, y: 0 };
  private readonly pools: Light[] = [];
  private poolCount = 0;
  private readonly glows: { x: number; y: number; size: number; a: number }[] = [];
  private glowCount = 0;
  private readonly chimneys: Point[] = [];
  private chimneyCount = 0;
  private readonly fires: Point[] = [];
  private fireCount = 0;
  private spotIds: string[];
  private readonly badgeKeys = new Map<string, string>();
  private readonly spotMarks = new Map<string, string>();
  private readonly tar = new TarShow();
  private tarFlames = 0;
  private tarGlows = 0;
  private readonly flightsNow: { gateId: string; from: { x: number; y: number }; to: { x: number; y: number }; pointed: boolean }[] = [];
  /** Pictures of the tar drawn with their fire this frame; stones of fire in the air; the buildings that throw them. */
  private tarFiery = 0;
  /** Where stones of fire have just come down; the stones of fire now in the air, by id; the catapults wearing their fire. */
  private readonly fireBursts: { x: number; y: number; t0: number }[] = [];
  private readonly fireShots = new Set<number>();
  /** The towers whose engine is at its shot: the step of the battle (parts counted) on which each loosed. */
  private readonly towerShots = new Map<string, number>();
  /** The stones of such towers: the share of the flight each waits unseen, until the engine's arm lets it go. */
  private readonly lateStones = new Map<number, number>();
  /** The step of the battle this frame shows, parts of a step counted. */
  private simNow = 0;
  /** What the engines show this frame (see `engineShown`). */
  private readonly enginesNow: { spotId: string; frame: number; release: number; frames: number }[] = [];
  private stonesWaiting = 0;
  private fireTowers = 0;
  private fireStones = 0;
  private igniters: ReadonlySet<string> = new Set();
  private tarOn = true;
  private readonly airFrame: AirFrame = {
    now: 0, dt: 0, night: 0, light: DAY_LIGHT, sunrise: 0, lights: this.pools, lightCount: 0,
    chimneys: this.chimneys, chimneyCount: 0, fires: this.fires, fireCount: 0, quality: 'full',
  };
  /** Sheets of blows with their point on the ground found from the figure itself. */
  private readonly aligned = new Map<string, Skin>();
  private scoutedSeed = Number.NaN;
  private scoutedDay = -1;
  private scoutedPhase = '';
  /** Buildings under attack, and until when each is marked. */
  private readonly alarms = new Map<string, number>();
  private scouted: { gateId: string; count: number; enemies: { enemy: string; count: number }[] }[] = [];
  private air!: Atmosphere;
  private readonly lights: Phaser.GameObjects.Image[] = [];
  private quality: Quality = 'full';
  private toNight = false;
  /** The shade over the screen's edges and the warmth of the sun: two layers of the page over the canvas. */
  private sunVeil: HTMLDivElement | null = null;
  private moonVeil: HTMLDivElement | null = null;
  /** The screen shakes until then, this hard. */
  private shakeUntil = 0;
  private shakeAmp = 0;

  private readonly units = new Map<number, UnitFigure>();
  private readonly buildings = new Map<string, BuildingFigure>();
  private readonly boxes = new Map<string, FigureBox>();
  private readonly skins = new Map<string, Skin>();
  private readonly shotStarts = new Map<number, Point>();
  private fading: Fading[] = [];
  private traces: Trace[] = [];
  private rushUntil = 0;
  private readonly markRow: Skin[] = [];
  private readonly flyers = new Set<string>();
  private readonly markSkins: { stun: Skin | null; slow: Skin | null; burn: Skin | null; poison: Skin | null; heal: Skin | null; sheep: Skin | null } = { stun: null, slow: null, burn: null, poison: null, heal: null, sheep: null };
  /** The shots with a look of their own in the air (a mage's fireball), by the shot. Put down when it is loosed, taken away when it lands. */
  private readonly bolts = new Map<number, string>();
  /** The modifiers in force, gathered once a frame for everything that asks the rules. */
  private mods: readonly ActiveMod[] = [];
  /** The gold «Трофеи» had earned when last looked at: a coin rises at the king when it grows. */
  private trophies = 0;
  private lastTrace = 0;
  private effects: Effect[] = [];
  private floats: FloatingText[] = [];
  /** The perks that have done their work this night. */
  private readonly firedTonight = new Set<string>();

  private art: Art = NO_ART;
  /** Names of the art's pictures that have loaded, and of those that have not. */
  private readonly ready = new Set<string>();
  private readonly failed: string[] = [];
  private groundFile: string | null = null;
  private artSettled = true;
  /** The pictures still to be sent for, in their order; how many are on their way; whether the wait after the first screen is over. */
  private artQueue: { entry: SpriteEntry; tier: ArtTier }[] = [];
  private artTiers = new Map<string, ArtTier>();
  private artDone = new Set<string>();
  private artFlying = 0;
  private artHeld = true;
  private artFront = true;
  private artPump: (() => void) | null = null;
  /** Whether the ground of the land of the scene has come, or has failed for good. */
  private groundSettled = true;
  private groundLoad: { version: number; done: Promise<void> } | null = null;
  /** Grows whenever a picture arrives: the figures on the field then choose their skins again. */
  private artVersion = 0;
  private readonly factors = new Map<string, number>();

  private night = 0;
  private selection: readonly string[] = [];
  private hover: string | null = null;
  private focus: string | null = null;
  private guide: { x: number; y: number; w: number; h: number } | null = null;
  /** The first pack of the night: its gate, how many come, and when the night began. */
  /** The plates of this frame, laid out before they are drawn so that no two lie on each other. */
  private readonly plateList: Plate[] = [];
  /** The enemies out of sight, by the gate they came through; kept between frames to spare the heap. */
  private readonly farFoes = new Map<string, { x: number; y: number; n: number; kinds: { enemy: string; count: number }[] }>();
  private surge: SurgeMark | null = null;
  private readonly gateTints = new Map<string, number>();
  private pulsed: { gateId: string; t0: number } | null = null;
  /** How much larger rings and bars are drawn when the land is seen from afar; 1 at the usual distance. */
  private farUp = 1;
  /** Where blows are falling: the fights of this moment, in cells. */
  private fights: { x: number; y: number; until: number }[] = [];
  /** The same, in points of the land, for the air. */
  private readonly fightSpots: { x: number; y: number }[] = [];
  private readonly fightAt: Point[] = [];
  private lastState: GameState | null = null;
  private figureRes = 2;

  /** The picture of the land painted by the game, and the painted ground's pictures over it. */
  private landImg: Phaser.GameObjects.Image | null = null;
  private groundImgs: Phaser.GameObjects.Image[] = [];
  private artBase = '';
  /** Grows with every change of land: a ground that comes for an old land is not put down. */
  private landVersion = 0;
  private readonly loadedGrounds = new Map<string, string>();

  constructor(private world: World) {
    this.spotIds = [CASTLE_SPOT, ...world.land.spots.map((s) => s.id)];
    this.rig = new CameraRig(world.land, { w: 1280, h: 720 }, insetsFor({ w: 1280, h: 720 }));
  }

  get camera(): CameraControl {
    return this.rig;
  }

  mount(parent: HTMLElement): Promise<void> {
    this.parent = parent;
    const vp = this.viewportOf(parent);
    this.dpr = pixelRatio(window.devicePixelRatio);
    this.figureRes = this.dpr > 1 ? 3 : 2;
    this.rig.setViewport(vp, insetsFor(vp));
    return new Promise((resolve) => {
      this.scene.onCreate = () => {
        this.build();
        resolve();
      };
      this.scene.onUpdate = (dt) => this.frameHandler?.(dt);
      this.game = new Phaser.Game({
        type: Phaser.AUTO,
        parent,
        backgroundColor: '#1d2f1a',
        banner: false,
        audio: { noAudio: true },
        // Touches, clicks and keys are read by the game's own input layer.
        input: { keyboard: false, mouse: false, touch: false, gamepad: false, windowEvents: false },
        disableContextMenu: false,
        autoFocus: false,
        render: { antialias: true, powerPreference: 'high-performance' },
        // The one place where the density of the screen is applied: the canvas has `dpr` pixels per point.
        scale: {
          mode: Phaser.Scale.NONE,
          width: Math.round(vp.w * this.dpr),
          height: Math.round(vp.h * this.dpr),
          zoom: 1 / this.dpr,
        },
        scene: this.scene,
      });
    });
  }

  onFrame(handler: ((dtMs: number) => void) | null): void {
    this.frameHandler = handler;
  }

  private contextHandler: ((lost: boolean) => void) | null = null;

  onContext(handler: ((lost: boolean) => void) | null): void {
    this.contextHandler = handler;
  }

  get renderer(): unknown {
    return this.game?.renderer ?? null;
  }

  private viewportOf(el: HTMLElement): Viewport {
    const r = el.getBoundingClientRect();
    return { w: Math.max(1, Math.round(r.width)), h: Math.max(1, Math.round(r.height)) };
  }

  /* ---------- setting the scene up ---------- */

  /**
   * The ground drawn by the game itself: the strip of forest around the land, and the land too while
   * the painted ground has not come. One picture, as sharp as the screen needs and the video card allows.
   */
  private paintLand(): void {
    const scene = this.scene;
    const size = groundSize(this.world.land);
    const gl = (this.game!.renderer as { gl?: WebGLRenderingContext }).gl;
    const maxTexture = gl ? (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) : 2048;
    const wanted = normalScale(this.rig.viewport) * this.dpr;
    const res = Math.max(0.5, Math.min(2, Math.max(1, wanted), maxTexture / size.w, maxTexture / size.h));
    const ground = document.createElement('canvas');
    ground.width = Math.floor(size.w * res);
    ground.height = Math.floor(size.h * res);
    const gctx = ground.getContext('2d')!;
    gctx.scale(res, res);
    paintGround(gctx, this.world.land);
    scene.textures.addCanvas('ph.ground', ground);
    this.landImg = scene.add.image(-GROUND_MARGIN * CELL_W, -GROUND_MARGIN * CELL_H, 'ph.ground')
      .setOrigin(0, 0).setScale(size.w / ground.width, size.h / ground.height).setDepth(DEPTH.ground);
  }

  setWorld(world: World): void {
    const other = world.land.id !== this.world.land.id;
    this.world = world;
    if (!other) return;
    this.landVersion += 1;
    this.spotIds = [CASTLE_SPOT, ...world.land.spots.map((s) => s.id)];
    this.rig.setMap(world.land);
    this.hover = null;
    this.hoverSquad = null;
    this.focus = null;
    this.guide = null;
    this.selection = [];
    this.scoutedSeed = Number.NaN;
    this.scoutedDay = -1;
    this.alarms.clear();
    this.fights = [];
    this.lastState = null;
    if (!this.game) return;
    const textures = this.scene.textures;
    // The land's own pictures go; those of the new land are made.
    this.landImg?.destroy();
    textures.remove('ph.ground');
    this.paintLand();
    this.air.destroy();
    this.air = new Atmosphere(this.scene, world.land, { low: DEPTH.water, mid: DEPTH.air, night: DEPTH.night, high: DEPTH.glow });
    for (const img of this.groundImgs) img.destroy();
    this.groundImgs = [];
    for (const key of this.outerKeys) if (textures.exists(key)) textures.remove(key);
    this.outerKeys = [];
    if (textures.exists(GROUND_KEY)) textures.remove(GROUND_KEY);
    this.groundFile = null;
    // The figures of the spots and of the battle: made anew as they are drawn.
    for (const fig of this.buildings.values()) for (const img of fig.imgs) img.destroy();
    this.buildings.clear();
    for (const fig of this.units.values()) fig.img.destroy();
    this.units.clear();
    for (const f of this.fading) f.img.destroy();
    this.fading = [];
    for (const f of this.floats) f.text.destroy();
    this.floats = [];
    this.traces = [];
    this.effects = [];
    this.shotStarts.clear();
    this.towerShots.clear();
    this.lateStones.clear();
    this.bolts.clear();
    // Pooled pictures that showed a stand-in of the old land let it go before it is removed: a
    // texture made again under the same name would not be taken up by them, and a removed one breaks the drawing.
    const gone = new Set(this.boxes.keys());
    for (const o of this.scene.children.list) {
      if (o instanceof Phaser.GameObjects.Image && gone.has(o.texture.key)) o.setTexture('__DEFAULT').setVisible(false);
    }
    for (const key of gone) if (textures.exists(key)) textures.remove(key);
    this.boxes.clear();
    this.badgeKeys.clear();
    this.skins.clear();
    void this.loadGround();
  }

  groundOf(landId: string): string | null {
    const known = this.loadedGrounds.get(landId);
    if (known) return known;
    if (landId === this.world.land.id) return this.groundFile;
    const entry = groundOf(this.art, landId);
    return entry ? groundFiles(entry.file)[0] : null;
  }

  /** The textures the outside of the land was baked into. */
  private outerKeys: string[] = [];

  /**
   * Outside the land: the kind of each edge cell runs on — rock as rock, water as water, anything
   * else as plain grass — painted with plain cells cut from the land's own picture, and every gate's
   * road leads on out of the land, fading into the grass. Baked once into a few large pictures (four
   * strips, each cut in pieces no wider than the video card takes), so that the scene holds a handful
   * of things for it, not hundreds. The air's shade deepens over it.
   */
  private bakeOutside(img: HTMLImageElement): void {
    const land = this.world.land;
    const m = OUTER_MARGIN;
    const pw = img.width / land.width, ph = img.height / land.height;
    const gl = (this.game!.renderer as { gl?: WebGLRenderingContext }).gl;
    const maxTexture = Math.min(4096, gl ? (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) : 2048);
    // Pixels of the baked pictures per cell across: half the painted ground's, enough for what lies in the shade.
    const rx = Math.max(8, Math.min(64, Math.floor(pw / 2)));
    const ry = rx * (CELL_H / CELL_W);
    const tiles = outerTiles(land, m);
    const roads = roadsOut(land);
    const strips = [
      { x0: -m, y0: -m, x1: land.width + m, y1: 0 },
      { x0: -m, y0: land.height, x1: land.width + m, y1: land.height + m },
      { x0: -m, y0: 0, x1: 0, y1: land.height },
      { x0: land.width, y0: 0, x1: land.width + m, y1: land.height },
    ];
    // A strip wider than the video card takes is cut in pieces.
    const perPiece = Math.max(1, Math.floor(maxTexture / rx) - 1);
    const pieces: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (const st of strips) for (let x = st.x0; x < st.x1; x += perPiece) pieces.push({ ...st, x0: x, x1: Math.min(st.x1, x + perPiece) });
    const textures = this.scene.textures;
    for (const [n, pc] of pieces.entries()) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil((pc.x1 - pc.x0) * rx);
      canvas.height = Math.ceil((pc.y1 - pc.y0) * ry);
      const ctx = canvas.getContext('2d')!;
      // Water is cut from the lower half of its cell: the bank lies along the top of the river's row.
      const cell = (fromX: number, fromY: number, x: number, y: number, flip: boolean, wet = false): void => {
        const dx = (x - pc.x0) * rx, dy = (y - pc.y0) * ry;
        const sy = fromY * ph + (wet ? ph * 0.45 : 0), sh = wet ? ph * 0.5 : ph;
        if (flip) {
          ctx.save();
          ctx.translate(dx + rx, dy);
          ctx.scale(-1, 1);
          ctx.drawImage(img, fromX * pw, sy, pw, sh, -1, -1, rx + 2, ry + 2);
          ctx.restore();
        } else ctx.drawImage(img, fromX * pw, sy, pw, sh, dx - 1, dy - 1, rx + 2, ry + 2);
      };
      for (const t of tiles) {
        if (t.x >= pc.x0 && t.x < pc.x1 && t.y >= pc.y0 && t.y < pc.y1) cell(t.fromX, t.fromY, t.x, t.y, t.flip, t.kind === '~');
      }
      // The roads of the gates lead on out of the land and fade into the grass.
      for (const r of roads) {
        for (let k = 1; k <= ROAD_OUT; k += 1) {
          const x = r.x + r.dx * k, y = r.y + r.dy * k;
          if (x < pc.x0 || x >= pc.x1 || y < pc.y0 || y >= pc.y1) continue;
          ctx.globalAlpha = Math.max(0, 1 - (k - 0.5) / ROAD_OUT);
          cell(r.x, r.y, x, y, false);
          ctx.globalAlpha = 1;
        }
      }
      const key = `art.outer.${this.landVersion}.${n}`;
      textures.addCanvas(key, canvas);
      this.outerKeys.push(key);
      this.groundImgs.push(this.scene.add.image(wx(pc.x0), wy(pc.y0), key).setOrigin(0, 0)
        .setDisplaySize(wx(pc.x1 - pc.x0), wy(pc.y1 - pc.y0)).setDepth(DEPTH.ground + 1));
    }
  }

  sceneSize(): number {
    return this.scene.children?.length ?? 0;
  }

  /** The painted ground of the land, if the art has one. Resolves when it is down, or has failed. */
  private loadGround(): Promise<void> {
    const entry = groundOf(this.art, this.world.land.id);
    if (!entry) { this.groundSettled = true; return Promise.resolve(); }
    const version = this.landVersion;
    // Asked for twice for one land (by the battle that begins and by the queue of pictures), it is laid once.
    if (this.groundLoad?.version === version) return this.groundLoad.done;
    this.groundSettled = false;
    const done = this.fetchGround(entry.file, version).finally(() => {
      if (version === this.landVersion) this.groundSettled = true;
    });
    this.groundLoad = { version, done };
    return done;
  }

  private async fetchGround(entryFile: string, version: number): Promise<void> {
    for (const file of groundFiles(entryFile)) {
      try {
        const img = await loadImage(artUrl(this.artBase, file, this.art.version));
        if (!this.game || version !== this.landVersion) return;
        const tex = this.scene.textures.addImage(GROUND_KEY, img);
        if (!tex) throw new Error('not a texture');
        const land = this.world.land;
        const w = wx(land.width), h = wy(land.height);
        this.groundImgs.push(this.scene.add.image(0, 0, GROUND_KEY).setOrigin(0, 0).setDisplaySize(w, h).setDepth(DEPTH.ground + 1));
        this.bakeOutside(img);
        this.groundFile = file;
        this.loadedGrounds.set(this.world.land.id, file);
        return;
      } catch {
        // The next format is tried.
      }
    }
    console.warn('Оплот: нарисованная земля не загрузилась — земля рисуется по клеткам.');
  }

  private build(): void {
    const scene = this.scene;
    this.fitCanvas();
    // A lost picture is made again by the engine itself; the battle waits for it.
    const renderer = this.game!.renderer;
    if (renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
      renderer.on(Phaser.Renderer.Events.LOSE_WEBGL, () => this.contextHandler?.(true));
      renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, () => this.contextHandler?.(false));
    }

    this.paintLand();

    this.plates = scene.add.graphics().setDepth(DEPTH.plates);
    this.decals = scene.add.graphics().setDepth(DEPTH.decals);
    // Over the night: an arrow in flight is seen in the dark as by day.
    this.shots = scene.add.graphics().setDepth(DEPTH.night + 6);
    this.bars = scene.add.graphics().setDepth(DEPTH.bars);
    this.fx = scene.add.graphics().setDepth(DEPTH.fx);
    this.marks = scene.add.graphics().setDepth(DEPTH.marks);

    this.air = new Atmosphere(scene, this.world.land, { low: DEPTH.water, mid: DEPTH.air, night: DEPTH.night, high: DEPTH.glow });

    // The corners of the screen are in shade, and the sun warms it from the upper left; by night the shade is deeper and cold.
    const veil = (css: string): HTMLDivElement => {
      const el = document.createElement('div');
      el.style.cssText = `position:absolute;inset:0;pointer-events:none;transition:opacity 1.2s linear;${css}`;
      this.parent?.appendChild(el);
      return el;
    };
    this.sunVeil = veil('background:radial-gradient(ellipse 85% 80% at 24% 14%, rgba(255,232,160,0.16), rgba(255,232,160,0) 60%), radial-gradient(ellipse 110% 105% at 46% 44%, rgba(0,0,0,0) 58%, rgba(38,22,4,0.34) 100%);');
    this.moonVeil = veil('opacity:0;background:radial-gradient(ellipse 105% 100% at 50% 46%, rgba(0,0,0,0) 52%, rgba(4,8,30,0.55) 100%);');

    // A warm spot of light, for the night.
    const light = document.createElement('canvas');
    light.width = 256;
    light.height = 256;
    const lctx = light.getContext('2d')!;
    const glow = lctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    glow.addColorStop(0, 'rgba(255, 206, 130, 1)');
    glow.addColorStop(0.45, 'rgba(255, 170, 90, 0.42)');
    glow.addColorStop(1, 'rgba(255, 150, 70, 0)');
    lctx.fillStyle = glow;
    lctx.fillRect(0, 0, 256, 256);
    scene.textures.addCanvas(LIGHT_KEY, light);

    // The soft shadow that lies under everything that stands on the ground.
    const shadow = document.createElement('canvas');
    shadow.width = 128;
    shadow.height = 128;
    const sctx = shadow.getContext('2d')!;
    const dark = sctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    dark.addColorStop(0, 'rgba(14, 22, 8, 0.62)');
    dark.addColorStop(0.45, 'rgba(14, 22, 8, 0.42)');
    dark.addColorStop(1, 'rgba(14, 22, 8, 0)');
    sctx.fillStyle = dark;
    sctx.fillRect(0, 0, 128, 128);
    scene.textures.addCanvas(SHADOW_KEY, shadow);

    // The ring under a figure's feet: drawn once, tinted and sized where it is used.
    const ring = document.createElement('canvas');
    ring.width = 192;
    ring.height = 80;
    const rctx = ring.getContext('2d')!;
    rctx.lineWidth = 7;
    rctx.strokeStyle = '#fff';
    rctx.beginPath();
    rctx.ellipse(96, 40, 90, 34, 0, 0, Math.PI * 2);
    rctx.stroke();
    scene.textures.addCanvas(RING_KEY, ring);
  }

  /** Makes the canvas fill its parent, whatever the scale manager has set. */
  private fitCanvas(): void {
    const canvas = this.game?.canvas;
    if (!canvas) return;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
  }

  resize(): void {
    if (!this.parent || !this.game) return;
    const vp = this.viewportOf(this.parent);
    this.dpr = pixelRatio(window.devicePixelRatio);
    this.rig.setViewport(vp, insetsFor(vp));
    const w = Math.round(vp.w * this.dpr);
    const h = Math.round(vp.h * this.dpr);
    this.game.scale.setZoom(1 / this.dpr);
    this.game.scale.resize(w, h);
    this.scene.cameras.main?.setSize(w, h);
    this.fitCanvas();
  }

  destroy(): void {
    this.frameHandler = null;
    this.game?.destroy(true);
    this.game = null;
  }

  /* ---------- the art ---------- */

  loadArt(art: Art, base: string): Promise<ArtStatus> {
    if (!this.game) return Promise.resolve(this.artStatus());
    this.art = art;
    this.artSettled = false;
    this.artFront = false;
    this.artBase = base;
    const load = loadImage;

    const sprite = async (e: SpriteEntry): Promise<void> => {
      try {
        const img = await load(artUrl(base, e.file, art.version));
        if (!this.game) return;
        const tex = this.scene.textures.addImage(artKey(e.key), img);
        if (!tex) throw new Error('not a texture');
        if (e.strip) for (let i = 0; i < e.strip.frames; i += 1) tex.add(i, 0, Math.round(i * e.strip.frameW), 0, Math.round(e.strip.frameW), e.h);
        this.ready.add(e.key);
        this.artVersion += 1;
        this.skins.clear();
      } catch {
        this.failed.push(e.key);
        console.warn(`Оплот: картинка «${e.key}» (${e.file}) не загрузилась — рисуется заглушка.`);
      }
      this.artDone.add(e.key);
    };

    // Not all at once: the first screen's own pictures first, then — after a pause that lets that screen
    // be drawn — the rest, a few at a time, in the order a new player meets them.
    this.artQueue = artOrder(art.sprites.values(), this.earlyKinds());
    this.artTiers = new Map(this.artQueue.map((q) => [q.entry.key, q.tier]));
    this.artDone = new Set();
    this.artHeld = true;
    return new Promise<ArtStatus>((done) => {
      let groundIn = false;
      const pump = (): void => {
        const frontLeft = this.artQueue.some((q) => q.tier === 0) || [...this.artTiers].some(([key, tier]) => tier === 0 && !this.artDone.has(key));
        if (!this.artFront && !frontLeft) {
          this.artFront = true;
          // The ground is the battle's, not the first screen's (the list of lands covers the field): it is the first thing sent for behind that screen.
          void this.loadGround().then(() => { groundIn = true; pump(); });
          // A battle already asked for does not wait for the pause.
          if (this.artQueue.length === 0) this.artHeld = false;
          else if (this.artHeld) setTimeout(() => { this.artHeld = false; pump(); }, ART_PAUSE_MS);
        }
        const limit = this.artHeld ? ART_AT_ONCE : ART_AT_ONCE_BEHIND;
        while (this.artFlying < limit && this.artQueue.length > 0 && (!this.artHeld || this.artQueue[0].tier === 0)) {
          const next = this.artQueue.shift()!;
          this.artFlying += 1;
          void sprite(next.entry).then(() => { this.artFlying -= 1; pump(); });
        }
        if (this.artQueue.length === 0 && this.artFlying === 0 && groundIn && !this.artSettled) {
          this.artSettled = true;
          this.artPump = null;
          done(this.artStatus());
        }
      };
      this.artPump = pump;
      this.groundSettled = groundOf(art, this.world.land.id) === null;
      pump();
    });
  }

  hurryArt(): void {
    if (!this.artHeld) return;
    this.artHeld = false;
    this.artPump?.();
  }

  /** The kinds whose sheets of walking and striking come first: the king, the squads anyone may build, the enemies of the first nights of the land. */
  private earlyKinds(): Set<string> {
    const { content, land } = this.world;
    const out = new Set<string>(['king']);
    for (const def of Object.values(content.buildings)) for (const v of def.variants) if (v.squad && !v.locked) out.add(v.squad.unit);
    for (const night of land.nights.slice(0, 3)) for (const wave of night) for (const u of wave.units) out.add(u.enemy);
    return out;
  }

  artStatus(): ArtStatus {
    let total = 0, done = 0;
    for (const [key, tier] of this.artTiers) if (tier <= BATTLE_TIER) { total += 1; if (this.artDone.has(key)) done += 1; }
    // The ground of a land chosen later is waited for as well, though everything else came long ago.
    const ready = this.groundSettled && (this.artSettled || done === total);
    return {
      total: this.art.sprites.size, loaded: this.ready.size, failed: [...this.failed], ground: this.groundFile, settled: this.artSettled,
      front: this.artFront, battle: { ready, done: done + (this.groundSettled ? 1 : 0), total: total + 1 },
    };
  }

  /** How much larger than painted a level of a building is drawn, so that levels never shrink. */
  private factorOf(key: string): number {
    const known = this.factors.get(key);
    if (known !== undefined) return known;
    const m = /^(building\..+)\.([123])$/.exec(key);
    const base = m ? m[1] : key;
    const heights = [1, 2, 3].map((level) => {
      const e = this.art.sprites.get(`${base}.${level}`) ?? (level === 1 ? this.art.sprites.get(base) : undefined);
      return e ? e.h : null;
    });
    const all = levelFactors(heights);
    this.factors.set(base, all[0]);
    for (let level = 1; level <= 3; level += 1) if (this.art.sprites.has(`${base}.${level}`)) this.factors.set(`${base}.${level}`, all[level - 1]);
    return this.factors.get(key) ?? 1;
  }

  /** The skin of the first of the names the art has a loaded picture for, or null. */
  /** A painted mark over a unit's head, on a dark disc: a green drop would be lost on the grass. False when the art has none. */
  private paintMark(skin: Skin | null, x: number, y: number): boolean {
    if (!skin) return false;
    this.bars.fillStyle(0x1a120c, 0.55);
    this.bars.fillCircle(x, y, 13);
    this.stamp(skin.key).setPosition(x, y).setDisplaySize(24, 24 * (skin.h / skin.w)).setDepth(DEPTH.bars + 1);
    return true;
  }

  private artSkin(keys: readonly string[], building: boolean): Skin | null {
    const key = pickSprite(keys, (k) => this.ready.has(k));
    if (key === null) return null;
    const known = this.skins.get(key);
    if (known) return known;
    const e = this.art.sprites.get(key)!;
    const p = placementOf(this.art, e);
    const k = building ? this.factorOf(key) : 1;
    const skin: Skin = { key: artKey(key), scale: p.scale * k, w: p.w * k, h: p.h * k, ax: p.anchorX, ay: p.anchorY, art: true, strip: e.strip, hit: e.hitFrame ?? e.releaseFrame };
    this.skins.set(key, skin);
    return skin;
  }

  /* ---------- stand-in figures ---------- */

  /** Makes sure the stand-in texture exists and returns its skin. */
  private standIn(key: string, box: () => FigureBox, paint: (ctx: CanvasRenderingContext2D) => void): Skin {
    let b = this.boxes.get(key);
    if (!b) {
      b = box();
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(b.w * this.figureRes);
      canvas.height = Math.ceil(b.h * this.figureRes);
      const ctx = canvas.getContext('2d')!;
      ctx.scale(this.figureRes, this.figureRes);
      paint(ctx);
      this.scene.textures.addCanvas(key, canvas);
      this.boxes.set(key, b);
    }
    return { key, scale: 1 / this.figureRes, w: b.w, h: b.h, ax: b.anchorX, ay: b.anchorY, art: false, strip: null, hit: null };
  }

  /** The sheet of a building's shot (`building.<variant>[.<level>].shot`), or null where the art has none; `layer` names a picture laid over it (its fire). */
  private shotSheet(b: { variantId: string | null; level: number }, layer = ''): Skin | null {
    const sheet = this.artSkin([`building.${b.variantId}${b.level > 1 ? `.${b.level}` : ''}.shot${layer}`], false);
    return sheet?.strip ? sheet : null;
  }

  /** The engines at their shot this frame — the frame of the sheet each shows and its frame of the release — and the stones still unseen on their arms. */
  get engineShown(): { engines: readonly { spotId: string; frame: number; release: number; frames: number }[]; waiting: number } {
    return { engines: this.enginesNow, waiting: this.stonesWaiting };
  }

  private buildingSkin(b: BuildingState, r: Rect): Skin {
    const fallen = !isStanding(b);
    const face = { spotId: b.spotId, kind: b.kind, variantId: b.variantId, level: b.level, fallen, w: r.w, h: r.h };
    const keys = buildingSpriteKeys(face);
    const source = brokenWallSource(face);
    if (source !== null) {
      // A wall falls along its whole length: the art's own picture of it, or one cut from the whole wall.
      const own = this.artSkin(keys.slice(0, 1), true);
      if (own) return own.whole ? own : this.asWhole(keys[0], own);
      const cut = this.brokenWall(source, r.h > r.w);
      if (cut) return cut;
    }
    const art = this.artSkin(keys, true);
    if (art) return art;
    // A variant without a picture of its own wears the picture of the first variant of its building, with a badge.
    const lent = b.variantId === null ? null : this.artSkin(borrowedSpriteKeys(face, baseVariant(this.world.content, b.kind, b.variantId)), true);
    if (lent && b.variantId !== null) {
      const key = `${lent.key}#${b.variantId}`;
      let skin = this.skins.get(key);
      if (!skin) {
        skin = { ...lent, badge: Phaser.Display.Color.ValueToColor(variantBadge(b.variantId).color).color };
        this.skins.set(key, skin);
      }
      return skin;
    }
    if (fallen) return this.standIn(`ph.ruin.${r.w}x${r.h}`, () => ruinBox(r.w, r.h), (ctx) => paintRuin(ctx, r.w, r.h));
    const look = buildingLook(b.kind, b.variantId);
    return this.standIn(`ph.b.${b.variantId ?? b.kind}.${b.level}.${r.w}x${r.h}`, () => buildingBox(look, r.w, r.h), (ctx) => paintBuilding(ctx, look, r.w, r.h, b.level));
  }

  private asWhole(key: string, skin: Skin): Skin {
    const whole = { ...skin, whole: true };
    this.skins.set(key, whole);
    return whole;
  }

  /** The picture of a broken wall, cut from the picture of the whole one. Null while that has not come. */
  private brokenWall(source: string, upright: boolean): Skin | null {
    const key = `${source}.broken`;
    const known = this.skins.get(key);
    if (known) return known;
    const whole = this.artSkin([source], true);
    if (!whole) return null;
    const name = artKey(key);
    // Made once: it is cut from a picture that does not change, and the walls on the field hold it —
    // taken away and made again when another picture comes (they come during the battle now), it would
    // leave those walls with nothing to draw.
    if (this.scene.textures.exists(name)) {
      const kept: Skin = { ...whole, key: name, whole: true };
      this.skins.set(key, kept);
      return kept;
    }
    const e = this.art.sprites.get(source)!;
    const canvas = document.createElement('canvas');
    canvas.width = e.w;
    canvas.height = e.h;
    const img = this.scene.textures.get(whole.key).getSourceImage() as CanvasImageSource;
    // Kept in ordinary memory: a picture cut and patched like this one is slow to make on the video card.
    paintBrokenWall(canvas.getContext('2d', { willReadFrequently: true })!, img, e.w, e.h, upright);
    this.scene.textures.addCanvas(name, canvas);
    const skin: Skin = { ...whole, key: name, whole: true };
    this.skins.set(key, skin);
    return skin;
  }

  private spotSkin(kind: BuildingKind, r: Rect): Skin {
    return this.artSkin(['building.spot'], false)
      ?? this.standIn(`ph.spot.${kind}.${r.w}x${r.h}`, () => spotBox(r.w, r.h), (ctx) => paintSpot(ctx, kind, r.w, r.h));
  }

  private unitSkins(asked: string, side: 'ally' | 'enemy', worn: string = asked, weapon?: { projectileSpeed?: number; intervalSec: number }): { still: Skin; walk: Skin | null; strike: Skin | null; pace: Pace | null; mark: number | null; lunge: Skin | null } {
    const look = unitLook(asked, side);
    // Its own picture if the art has one; else the picture, the walk and the blow of the kind it is made from, with a mark.
    // `worn` names another set of pictures for the same unit (the king with a bow); without them, its usual ones.
    const dressed = worn !== asked ? this.artSkin(unitSpriteKeys(worn), false) : null;
    const own = dressed ?? this.artSkin(unitSpriteKeys(asked), false);
    const base = baseKind(this.world.content, asked);
    const lent = own || base === asked ? null : this.artSkin(unitSpriteKeys(base), false);
    const kind = dressed ? worn : lent ? base : asked;
    const mark = lent ? Phaser.Display.Color.ValueToColor(variantBadge(asked).color).color : null;
    const still = own ?? lent
      ?? this.standIn(`ph.u.${asked}`, () => unitBox(look), (ctx) => paintUnit(ctx, look));
    const walk = still.art && !STILL_WALK.has(kind) ? this.artSkin([walkKey(kind)], false) : null;
    // A blow, or a shot for those who shoot: a sheet of frames played once.
    const def = this.world.content.units[asked];
    const shoots = (weapon ?? this.world.content.units[kind]?.attack)?.projectileSpeed !== undefined;
    const sheet = still.art && STRIKE_SHEETS.has(kind) ? this.artSkin([shoots ? shootKey(kind) : strikeKey(kind)], false) : null;
    const strike = sheet?.strip ? this.alignedSheet(sheet, still) : null;
    const pace = strike?.strip
      ? paceOf({ frames: strike.strip.frames, fps: strike.strip.fps, hit: strike.hit ?? Math.floor(strike.strip.frames / 2) },
        ((weapon ?? def?.attack)?.intervalSec ?? 1) * 1000)
      : null;
    // A leaper's sheet is not played where it stands: it is shown at the enemy, in the middle of the leap.
    const leaps = def?.attack.leap !== undefined;
    return { still, walk, strike: leaps ? null : strike, pace: leaps ? null : pace, mark, lunge: leaps ? strike : null };
  }

  /**
   * A sheet of a blow stands its figure where the still picture does: the frames of the art are
   * wider than the figure (the swing of a weapon, now and then a stray speck), so its point on the
   * ground is found anew from the body itself — the columns that have a good deal drawn in them —
   * in its first frame and in the still picture. Done once for each sheet.
   */
  private alignedSheet(sheet: Skin, still: Skin): Skin {
    const known = this.aligned.get(sheet.key);
    if (known) return known;
    let skin = sheet;
    try {
      const body = (key: string, w: number): number | null => {
        const img = this.scene.textures.get(key).getSourceImage() as CanvasImageSource & { height: number };
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w));
        c.height = img.height;
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let first = -1, last = -1;
        for (let x = 0; x < c.width; x += 1) {
          let n = 0;
          for (let y = 0; y < c.height; y += 1) if (d[(y * c.width + x) * 4 + 3] > 64) n += 1;
          if (n >= 6) {
            if (first < 0) first = x;
            last = x;
          }
        }
        return first < 0 ? null : (first + last) / 2;
      };
      const px = (s: Skin): number => s.w / s.scale;
      const stillMid = body(still.key, px(still));
      const sheetMid = body(sheet.key, px(sheet));
      if (stillMid !== null && sheetMid !== null) {
        const fromFoot = stillMid - still.ax * px(still);
        skin = { ...sheet, ax: Math.max(0, Math.min(1, (sheetMid - fromFoot) / px(sheet))) };
      }
    } catch {
      // A picture that cannot be read keeps the anchor the art gave it.
    }
    this.aligned.set(sheet.key, skin);
    return skin;
  }

  /** What a figure shows now: for the browser check. */
  figureStatus(unitId: number): { sheet: 'strike' | 'walk' | 'still'; frame: number; walked: number } | null {
    const fig = this.units.get(unitId);
    if (!fig) return null;
    const key = fig.img.texture.key;
    const sheet = fig.strike && key === fig.strike.key ? 'strike' : fig.walk && key === fig.walk.key ? 'walk' : 'still';
    return { sheet, frame: Number(fig.img.frame.name) || 0, walked: fig.walked };
  }

  /** Shows a skin on a picture. A picture of the art is mirrored when it looks to the left; a stand-in never is. */
  private wear(img: Phaser.GameObjects.Image, skin: Skin, left: boolean, frame?: number): void {
    if (img.texture.key !== skin.key) img.setTexture(skin.key, skin.strip ? frame ?? 0 : undefined);
    else if (skin.strip && frame !== undefined) img.setFrame(frame);
    const flip = left && skin.art;
    img.setFlipX(flip).setOrigin(flip ? mirrored(skin.ax) : skin.ax, skin.ay);
  }

  /** A picture for this frame only. */
  private stamp(key: string, frame?: number): Phaser.GameObjects.Image {
    let img = this.stamps[this.stampsUsed];
    if (!img) {
      img = this.scene.add.image(0, 0, key);
      this.stamps.push(img);
    }
    this.stampsUsed += 1;
    if (img.texture.key !== key) img.setTexture(key, frame);
    else if (frame !== undefined) img.setFrame(frame);
    return img.setVisible(true).setRotation(0).setFlipX(false).setFlipY(false).setAlpha(1).setOrigin(0.5, 0.5).setBlendMode(Phaser.BlendModes.NORMAL).clearTint();
  }

  /** A figure's picture over the night, for this frame only. */
  private nightFigure(key: string, frame?: number): Phaser.GameObjects.Image {
    let img = this.nightFigs[this.nightFigsUsed];
    if (!img) {
      img = this.scene.add.image(0, 0, key);
      this.nightFigs.push(img);
    }
    this.nightFigsUsed += 1;
    if (img.texture.key !== key) img.setTexture(key, frame);
    else if (frame !== undefined) img.setFrame(frame);
    return img.setVisible(true);
  }

  /** How bright the fires make the point (x, y), 0…1 and over: as the light of the hour is painted, from the pools of the frame before. */
  private litAt(x: number, y: number): number {
    let lit = 0;
    for (let i = 0; i < this.poolCount; i += 1) {
      const p = this.pools[i];
      const dx = (x - p.x) / p.r, dy = (y - p.y) / (p.r * 0.86);
      const d2 = dx * dx + dy * dy;
      if (d2 >= 1) continue;
      const d = Math.sqrt(d2);
      // The same fall-off as the pool's picture has.
      const f = d < 0.22 ? 1 - (d / 0.22) * 0.3 : d < 0.55 ? 0.7 - ((d - 0.22) / 0.33) * 0.48 : 0.22 * (1 - (d - 0.55) / 0.45);
      lit += p.a * f;
    }
    return lit;
  }

  /** Whether something `w` wide and `tall` high at (x, y) stands behind a building other than a wall, and against its picture. */
  private behindBuilding(x: number, y: number, w: number, tall: number): boolean {
    for (let i = 0; i < this.coverCount; i += 1) {
      const c = this.covers[i];
      if (c.wall || y >= c.y1) continue;
      // The cover is the middle of the building's picture; a figure counts by the middle of its own.
      const e = (c.x1 - c.x0) * 0.08;
      if (x + w * 0.3 > c.x0 - e && x - w * 0.3 < c.x1 + e && y > c.y0 - (c.y1 - c.y0) * 0.05 && y - tall < c.y1) return true;
    }
    return false;
  }

  private shadowStamp(): Phaser.GameObjects.Image {
    let img = this.shadows[this.shadowsUsed];
    if (!img) {
      img = this.scene.add.image(0, 0, SHADOW_KEY).setDepth(DEPTH.shadows);
      this.shadows.push(img);
    }
    this.shadowsUsed += 1;
    return img.setVisible(true);
  }

  /** The soft shadow of something `w` points wide that stands at (x, y): where it touches the ground. */
  private shadow(x: number, y: number, w: number, strength = 1): void {
    this.shadowStamp().setOrigin(0.5, 0.5).setRotation(0).setPosition(x + w * 0.04, y).setDisplaySize(w, w * 0.34).setAlpha(0.85 * strength);
  }

  /**
   * The long shadow the sun casts: from the foot of something `w` wide and `tall` high, away from
   * the sun. It pales as the night comes. A slow machine does without.
   */
  private cast(x: number, y: number, w: number, tall: number): void {
    const day = 1 - this.night;
    if (this.quality !== 'full' || day < 0.05) return;
    const len = w * 0.55 + tall * 0.62;
    this.shadowStamp().setOrigin(0.16, 0.5).setPosition(x - w * 0.08, y - 1).setRotation(SHADOW_ANGLE)
      .setDisplaySize(len * 1.25, Math.max(10, w * 0.5)).setAlpha(0.8 * day);
  }

  /** A ring on the ground, `w` by `h` points, round (x, y). */
  private ring(x: number, y: number, w: number, h: number, color: number, alpha: number, depth: number): void {
    let img = this.rings[this.ringsUsed];
    if (!img) {
      img = this.scene.add.image(0, 0, RING_KEY);
      this.rings.push(img);
    }
    this.ringsUsed += 1;
    // Seen from afar, a ring keeps a size the eye can find.
    const m = this.farUp;
    img.setVisible(true).setPosition(x, y).setDisplaySize(w * 1.07 * m, h * 1.18 * m).setTint(color).setAlpha(alpha).setDepth(depth);
  }

  /** Whether a building stands in front of something `w` wide and `tall` high at (x, y). */
  private isHidden(x: number, y: number, w: number, tall: number): boolean {
    for (let i = 0; i < this.coverCount; i += 1) {
      const c = this.covers[i];
      if (y < c.y1 && y - tall * 0.45 > c.y0 && x > c.x0 - w * 0.2 && x < c.x1 + w * 0.2) return true;
    }
    return false;
  }

  /* ---------- a frame ---------- */

  render(state: GameState, world: World, prev: PrevPositions, alpha: number): void {
    if (!this.game) return;
    const now = viewNow();
    const dt = this.lastRender === 0 ? 0 : Math.min(0.1, (now - this.lastRender) / 1000);
    this.lastRender = now;
    this.lastState = state;

    // The camera. While the king is away it stays where it is.
    const king = kingOf(state);
    this.rig.update(king ? this.spotOf(king, prev, alpha, this.at) : null, dt);
    const cam = this.scene.cameras.main;
    cam.setZoom(this.rig.cam.scale * this.dpr);
    // With the whole land in sight the rings and the bars are drawn larger than their figures' share.
    this.farUp = Math.min(1.9, Math.max(1, FAR_SCALE / (this.rig.cellSize().w / CELL_W)));
    // A heavy blow shakes the screen for a moment.
    const shake = now < this.shakeUntil ? this.shakeAmp * ((this.shakeUntil - now) / 220) : 0;
    cam.centerOn(wx(this.rig.cam.x) + Math.sin(now * 0.09) * shake, wy(this.rig.cam.y) + Math.cos(now * 0.13) * shake);

    // The night falls through a dusk and lifts through a sunrise.
    const toNight = state.phase === 'night';
    if (toNight !== this.toNight) {
      this.toNight = toNight;
      if (this.sunVeil) this.sunVeil.style.opacity = toNight ? '0' : '1';
      if (this.moonVeil) this.moonVeil.style.opacity = toNight ? '1' : '0';
    }
    this.night = stepNight(this.night, toNight, dt);

    this.decals.clear();
    this.plates.clear();
    this.bars.clear();
    this.shots.clear();
    this.fx.clear();
    this.marks.clear();
    this.labelsUsed = 0;
    this.stampsUsed = 0;
    this.shadowsUsed = 0;
    this.ringsUsed = 0;
    this.nightFigsUsed = 0;
    this.coverCount = 0;

    this.mods = activeMods(state, world);
    this.simNow = state.tick + alpha;
    this.drawBuildings(state, world, now);
    this.drawUnits(state, prev, alpha, now, dt);
    this.drawFallen(now);
    this.drawShots(state, prev, alpha);
    this.drawMarks(state, world, now);
    this.drawNight(state, world, now, dt);
    this.drawEffects(now);
    this.drawEdgeMarks(state, world, now);
    for (let i = this.labelsUsed; i < this.labels.length; i += 1) this.labels[i].setVisible(false);
    this.rest(this.stamps, this.stampsUsed);
    this.rest(this.shadows, this.shadowsUsed);
    this.rest(this.rings, this.ringsUsed);
    this.rest(this.nightFigs, this.nightFigsUsed);
  }

  /** Puts away the pictures of a pool that this frame had no use for. */
  private rest(pool: readonly Phaser.GameObjects.Image[], used: number): void {
    for (let i = used; i < pool.length && pool[i].visible; i += 1) pool[i].setVisible(false);
  }

  /** Where a unit is on this frame: between where it stood before the step and where it stands now. */
  private spotOf(u: { id: number; x: number; y: number }, prev: PrevPositions, alpha: number, out: Point): Point {
    const p = prev.units.get(u.id);
    // Someone who was not there before the step, or was moved far at once, is simply put in place.
    const jump = !p || Math.abs(p.x - u.x) + Math.abs(p.y - u.y) > 2;
    out.x = jump ? u.x : lerp(p.x, u.x, alpha);
    out.y = jump ? u.y : lerp(p.y, u.y, alpha);
    return out;
  }

  private drawBuildings(state: GameState, world: World, now: number): void {
    const day = state.phase === 'day';
    this.enginesNow.length = 0;
    for (const id of this.spotIds) {
      const r = footprintOf(world, id)!;
      const b = buildingAt(state, id);
      const kind = b ? b.kind : world.spots.get(id)!.kind;
      const skin = b ? this.buildingSkin(b, r) : this.spotSkin(kind, r);
      // A painted plot or heap of rubble is one cell large: a long footprint takes one per cell.
      const flat = !b || !isStanding(b);
      const tiles: Point[] = [];
      if (skin.art && flat && !skin.whole && r.w * r.h > 1) {
        for (let cy = 0; cy < r.h; cy += 1) for (let cx = 0; cx < r.w; cx += 1) tiles.push({ x: wx(r.x + cx + 0.5), y: wy(r.y + cy + 1) });
      } else {
        tiles.push({ x: wx(r.x + r.w / 2), y: wy(r.y + r.h) });
      }

      let fig = this.buildings.get(id);
      if (!fig) {
        fig = { imgs: [], sig: '', skin: null, shakeUntil: 0, popAt: 0 };
        this.buildings.set(id, fig);
      }
      const sig = `${skin.key}*${tiles.length}`;
      if (fig.sig !== sig) {
        fig.sig = sig;
        fig.skin = skin;
        while (fig.imgs.length < tiles.length) fig.imgs.push(this.scene.add.image(0, 0, skin.key));
        while (fig.imgs.length > tiles.length) fig.imgs.pop()!.destroy();
        for (const img of fig.imgs) this.wear(img, skin, false);
      }

      const baseX = wx(r.x + r.w / 2);
      const baseY = wy(r.y + r.h);
      const shake = now < fig.shakeUntil ? Math.sin(now / 14) * 2.2 : 0;
      // Just built: it rises out of the ground, a little past its size and back.
      const t = (now - fig.popAt) / 340;
      const pop = t >= 1 || t < 0 ? 1 : t < 0.6 ? lerp(0.5, 1.1, t / 0.6) : lerp(1.1, 1, (t - 0.6) / 0.4);
      fig.imgs.forEach((img, i) => {
        img.setPosition(tiles[i].x + shake, tiles[i].y).setScale(skin.scale * pop, skin.scale * pop);
      });
      // An engine at its shot: the frames of its sheet in the building's place, then the standing picture again.
      const loosed = this.towerShots.get(id);
      if (loosed !== undefined) {
        const sheet = b && isStanding(b) && fig.imgs.length === 1 ? this.shotSheet(b) : null;
        const k = sheet?.strip ? Math.floor(((this.simNow - loosed) * STEP_MS / 1000) * sheet.strip.fps) : -1;
        if (sheet?.strip && k >= 0 && k < sheet.strip.frames) {
          this.wear(fig.imgs[0], sheet, false, k);
          fig.imgs[0].setScale(sheet.scale * pop, sheet.scale * pop);
          // The standing picture is put back by the frame that finds the sheet played out.
          fig.sig = '';
          this.enginesNow.push({ spotId: id, frame: k, release: sheet.hit ?? 0, frames: sheet.strip.frames });
        } else this.towerShots.delete(id);
      }

      // A building that slows and burns those near it: how far, shown while its card is open, and faintly by night.
      const aura = b && isStanding(b) ? buildingAura(state, world, b, this.mods) : null;
      if (aura && (this.focus === id || !day)) {
        const cx = wx(r.x + r.w / 2), cy = wy(r.y + r.h / 2);
        const on = this.focus === id;
        this.fx.lineStyle(on ? 3 : 2, 0xff9a3c, on ? 0.9 : 0.3 + 0.08 * Math.sin(now / 500));
        this.fx.strokeEllipse(cx, cy, aura.radius * 2 * CELL_W, aura.radius * 2 * CELL_H);
        this.fx.fillStyle(0xff9a3c, on ? 0.1 : 0.04);
        this.fx.fillEllipse(cx, cy, aura.radius * 2 * CELL_W, aura.radius * 2 * CELL_H);
      }

      if (skin.badge !== undefined) {
        // A borrowed picture: a coloured badge at its corner tells the variant apart.
        const bx = baseX + skin.w * 0.3, by = baseY - skin.h * 0.82;
        this.bars.fillStyle(0x1a120c, 0.9);
        this.bars.fillCircle(bx, by, 11);
        this.bars.fillStyle(0xffcf4a, 1);
        this.bars.fillCircle(bx, by, 9.5);
        this.bars.fillStyle(skin.badge, 1);
        this.bars.fillCircle(bx, by, 7.5);
      }

      if (!b) {
        // An empty spot: a plot on the ground and a badge that says what may stand here, bright when there is gold for it.
        // Bright when there is gold for the cheapest of what may stand here.
        const rich = offersAt(state, world, id).some((o) => state.gold >= price(state, world, o.kind, 1, o.variant.id));
        for (const img of fig.imgs) img.setDepth(DEPTH.plates + 1).setAlpha(day ? 1 : skin.art ? 0.45 : 0.16).clearTint();
        if (!skin.art) {
          for (const img of fig.imgs) img.setAlpha(day ? (rich ? 0.9 + 0.1 * Math.sin(now / 320) : 0.5) : 0.16);
        } else if (day) {
          const size = badgeSize();
          // A spot that takes either house of soldiers wears neither's mark: one of its own, the same on both such spots.
          const both = kindsOf(world.spots.get(id)!);
          const mark: BadgeMark = both.length > 1 && both.every((k) => k === 'infantry' || k === 'archers') ? 'barracks' : kind;
          this.spotMarks.set(id, mark);
          const name = rich ? `${mark}+` : mark;
          let key = this.badgeKeys.get(name);
          if (key === undefined) {
            key = `ph.badge.${mark}.${rich ? 1 : 0}`;
            this.standIn(key, () => ({ w: size, h: size, anchorX: 0.5, anchorY: 0.5 }), (ctx) => paintBadge(ctx, mark, rich));
            this.badgeKeys.set(name, key);
          }
          // The badge keeps its size on the screen within reason: on a zoomed-out phone it would otherwise be a speck.
          const k = Math.min(1.7, Math.max(1, 0.8 / this.rig.cam.scale));
          const lift = rich ? Math.sin(now / 300 + r.x) * 2 : 0;
          this.stamp(key).setPosition(baseX, wy(r.y + r.h / 2) - 10 * k + lift).setScale(k / this.figureRes).setDepth(DEPTH.badges).setAlpha(rich ? 1 : 0.86);
          // What may stand here, in a word under the badge: with the whole land in sight (and always where
          // there is no pointer to hover with), else for the spot under the pointer.
          // A spot that takes two kinds has a name of its own, if the names have one for the pair.
          const takes = kindsOf(world.spots.get(id)!);
          const word = (takes.length > 1 ? this.spotNames?.names[takes.join('+')] : undefined) ?? this.spotNames?.names[kind];
          if (word && (this.spotNames!.always || this.wholeInSight() || this.hover === id)) {
            const at = this.screenOf(r.x + r.w / 2, r.y + r.h);
            const small = this.rig.viewport.h <= 500;
            // The name's box on the screen: under the badge, or over it where that place is taken. It is written
            // only where it lies on no badge of another spot and on no name written before it.
            const half = word.length * (small ? 4.3 : 4.0) + 2;
            const badges = this.emptyBadges(state, world, now);
            const free = (y: number): { x0: number; x1: number; y0: number; y1: number } | null => {
              const box = { x0: at.x - half, x1: at.x + half, y0: y - 7, y1: y + 7 };
              return badges.every((q) => q.id === id || q.x + 13 * k < box.x0 || q.x - 13 * k > box.x1 || q.y + 13 * k < box.y0 || q.y - 13 * k > box.y1)
                && this.nameBoxes.every((q) => q.x1 < box.x0 || q.x0 > box.x1 || q.y1 < box.y0 || q.y0 > box.y1) ? box : null;
            };
            const mid = this.screenOf(r.x + r.w / 2, r.y + r.h / 2);
            const under = at.y + 9, over = mid.y - 18 * k - 8;
            const y = this.hover === id || free(under) ? under : free(over) ? over : null;
            if (y !== null) {
              this.nameBoxes.push({ x0: at.x - half, x1: at.x + half, y0: y - 7, y1: y + 7 });
              this.label(word, at.x, y, rich ? '#fff3d6' : '#e6dcc4', small ? 0.82 : 0.62, this.hover === id ? 1 : 0.92);
            }
          }
        }
        continue;
      }

      if (b.ruined && day) {
        // A ruin that waits to be raised: a hammer on a gold plate over it, bright when there is gold for the work.
        const rich = state.gold >= repairCost(state, world, b);
        const k = Math.min(1.7, Math.max(1, 0.8 / this.rig.cam.scale));
        const hx = baseX, hy = wy(r.y + r.h / 2) - 16 * k + (rich ? Math.sin(now / 300 + r.x) * 2 : 0);
        const g = this.bars;
        g.fillStyle(0x1a120c, 0.9);
        g.fillCircle(hx, hy, 15 * k);
        g.fillStyle(rich ? 0xffcf4a : 0xb9a37a, 1);
        g.fillCircle(hx, hy, 13 * k);
        g.lineStyle(3.2 * k, 0x5a3a1c, 1);
        g.lineBetween(hx - 6 * k, hy + 7 * k, hx + 3 * k, hy - 2 * k);
        g.lineStyle(6.5 * k, 0x3a3f48, 1);
        g.lineBetween(hx - 1.5 * k, hy - 6.5 * k, hx + 7 * k, hy + 2 * k);
      }
      fig.imgs.forEach((img, i) => img.setDepth(tiles[i].y).setAlpha(1));
      if (!isStanding(b)) {
        if (!skin.whole) for (const p of tiles) this.shadow(p.x, p.y - 3, skin.w * 0.9, 0.7);
        else if (r.h > r.w) for (let cy = 0; cy < r.h; cy += 1) this.shadow(baseX + 4, wy(r.y + cy + 1) - 6, skin.w * 1.05, 0.7);
        else this.shadow(baseX, baseY - 5, skin.w * 1.02, 0.7);
        continue;
      }

      const top = baseY - skin.h * skin.ay;
      const left = baseX - skin.w * skin.ax;
      const cover = this.covers[this.coverCount] ?? (this.covers[this.coverCount] = { x0: 0, x1: 0, y0: 0, y1: 0, wall: false });
      cover.wall = b.kind === 'wall';
      this.coverCount += 1;
      cover.x0 = left + skin.w * 0.14;
      cover.x1 = left + skin.w * 0.86;
      cover.y0 = top + skin.h * 0.12;
      cover.y1 = baseY - 2;

      if (skin.art) {
        // A long wall casts a long shadow; everything else a round one under its base.
        if (r.h > r.w) {
          for (let cy = 0; cy < r.h; cy += 1) this.shadow(baseX + 6, wy(r.y + cy + 1) - 4, skin.w * 1.1);
          this.cast(baseX, baseY - 6, skin.w, wy(1));
        } else {
          this.shadow(baseX, baseY - 4, skin.w * 1.05);
          this.cast(baseX, baseY - 5, Math.min(skin.w, wx(r.w) * 1.2), skin.h * 0.8);
        }
      } else {
        this.decals.fillStyle(0x10160c, 0.26);
        this.decals.fillRect(wx(r.x) + 9, wy(r.y) + 10, wx(r.w) - 6, wy(r.h) - 6);
      }

      const full = maxHp(state, world, b, this.mods);
      if (b.hp < full) {
        const w = Math.min(Math.max(skin.w * 0.6, 40), 96);
        // «Последний рубеж»: while the castle is under half, its bar wears a rim of red and gold.
        if (id === CASTLE_SPOT && b.hp * 2 < full && hasPerk(state, 'lastStand')) {
          const beat = 0.75 + 0.25 * Math.sin(now / 260);
          this.bars.fillStyle(0xff5a2a, beat);
          this.bars.fillRect(baseX - w / 2 - 5, top - 15, w + 10, 16);
          this.bars.fillStyle(0xffd24a, 1);
          this.bars.fillRect(baseX - w / 2 - 3, top - 13, w + 6, 12);
        }
        this.bar(baseX - w / 2, top - 10, w, 6, b.hp / full, 0x6fd16a);
        // «Каменщики»: a wall left alone mends itself — a quiet green cross rising beside its bar.
        if (mending(state, id, b.hp, full)) {
          const t = (now % 1000) / 1000;
          const px = baseX + w / 2 + 10, py = top - 7 - 8 * t;
          this.bars.fillStyle(0x1a120c, 0.7 * (1 - t));
          this.bars.fillRect(px - 6, py - 3, 12, 6);
          this.bars.fillRect(px - 3, py - 6, 6, 12);
          this.bars.fillStyle(0x7dea6f, 1 - t * 0.8);
          this.bars.fillRect(px - 5, py - 2, 10, 4);
          this.bars.fillRect(px - 2, py - 5, 4, 10);
        }
      }
      // «Резерв»: a soldier on his way back — a small dial over the barracks fills as he comes.
      if (state.timers.length > 0 && b.kind !== 'wall') {
        const back = returning(state, id);
        back.forEach((share, i) => {
          const px = baseX + (i - (back.length - 1) / 2) * 16, py = top - 24;
          this.bars.fillStyle(0x1a120c, 0.85);
          this.bars.fillCircle(px, py, 7);
          this.bars.fillStyle(0x3b5a78, 1);
          this.bars.fillCircle(px, py, 5.5);
          this.bars.fillStyle(0x9fe8ff, 1);
          this.bars.slice(px, py, 5.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0.04, share)), false);
          this.bars.fillPath();
        });
      }
    }
  }

  private drawUnits(state: GameState, prev: PrevPositions, alpha: number, now: number, dt: number): void {
    if (this.tarOn) this.tar.update(state, this.world, this.mods, now, this.quality === 'full');
    const { seen, chosen } = this;
    seen.clear();
    chosen.clear();
    for (const spotId of this.selection) for (const s of soldiersOf(state, spotId)) chosen.add(s.id);
    const pointed = this.pointed;
    pointed.clear();
    if (this.hoverSquad !== null && !this.selection.includes(this.hoverSquad)) for (const s of soldiersOf(state, this.hoverSquad)) pointed.add(s.id);
    const castle = footprintOf(this.world, CASTLE_SPOT)!;
    const midX = castle.x + castle.w / 2;
    // How far the dark has come.
    const dark = Math.min(1, Math.max(0, (this.night - 0.3) / 0.6));
    // The painted marks of what holds a unit, looked up once a frame.
    const marks = this.markSkins;
    marks.stun = this.artSkin(MARK_KEYS.stun, false);
    marks.slow = this.artSkin(MARK_KEYS.slow, false);
    marks.burn = this.artSkin(MARK_KEYS.burn, false);
    marks.poison = this.artSkin(MARK_KEYS.poison, false);
    marks.heal = this.artSkin(MARK_KEYS.heal, false);
    marks.sheep = this.artSkin(MARK_KEYS.sheep, false);
    // Those that fly, by the game's own data: drawn over the field, with nothing of a walker's.
    const units = this.world.content.units;
    const flyers = this.flyers;
    flyers.clear();
    for (const id of Object.keys(units)) if (units[id].behaviour === 'flyer') flyers.add(id);
    const frenzy = FRENZY_KEYS.map((keys) => this.artSkin(keys, false));
    // «Знамя»: by night a faint ring round the king shows how far it reaches.
    const reach = state.phase === 'night' && state.king.onField ? bannerReach(state) : null;
    const lord = reach !== null ? kingOf(state) : undefined;
    const banner = reach !== null && lord && lord.hp > 0 ? { x: lord.x, y: lord.y, r: reach } : null;
    if (banner) {
      this.fx.lineStyle(2, 0xffd24a, 0.26 + 0.06 * Math.sin(now / 600));
      this.fx.strokeEllipse(wx(banner.x), wy(banner.y), banner.r * 2 * CELL_W, banner.r * 2 * CELL_H);
      this.fx.fillStyle(0xffd24a, 0.035);
      this.fx.fillEllipse(wx(banner.x), wy(banner.y), banner.r * 2 * CELL_W, banner.r * 2 * CELL_H);
    }
    // «Королевский лук»: he shoots standing and not on the walk. By night the ring of his bow's reach is
    // drawn while he stands, and fades as soon as he is led off: the sign of when the bow speaks.
    const archer = state.phase === 'night' && state.king.onField ? kingOf(state) : undefined;
    const bowDef = this.world.content.king;
    const bow = archer && archer.hp > 0 && bowDef ? kingWeapon(state, this.world, bowDef, this.mods) : undefined;
    const bowStands = bow?.projectileSpeed !== undefined && state.king.moveX === 0 && state.king.moveY === 0;
    this.bowReady += ((bowStands ? 1 : 0) - this.bowReady) * 0.25;
    if (archer && bow?.projectileSpeed !== undefined && this.bowReady > 0.03) {
      this.fx.lineStyle(2, 0xbfe6ff, 0.42 * this.bowReady);
      this.fx.strokeEllipse(wx(archer.x), wy(archer.y), bow.range * 2 * CELL_W, bow.range * 2 * CELL_H);
      this.fx.fillStyle(0xbfe6ff, 0.03 * this.bowReady);
      this.fx.fillEllipse(wx(archer.x), wy(archer.y), bow.range * 2 * CELL_W, bow.range * 2 * CELL_H);
    } else if (!archer) this.bowReady = 0;
    // «Трофеи»: every dozen felled by the king's own hand is a coin for the morning — it rises at him at once.
    const earned = trophiesEarned(state);
    if (earned !== null) {
      if (earned > this.trophies && state.phase === 'night') {
        const k = kingOf(state);
        if (k) {
          this.float(`+${earned - this.trophies}`, k.x, k.y - 1.1, now);
          this.effects.push({ type: 'rise', x: k.x, y: k.y, t0: now, dur: 700, r: 22, color: 0xffe07a });
        }
      }
      this.trophies = earned;
    }

    for (const u of state.units) {
      if (u.hp <= 0) continue;
      seen.add(u.id);
      let fig = this.units.get(u.id);
      // The king with a bow in his hands wears other pictures.
      const kingDef = u.id === KING_ID ? this.world.content.king : undefined;
      const weapon = kingDef ? kingWeapon(state, this.world, kingDef, this.mods) : undefined;
      // An enemy held as a sheep wears a sheep's: its own come back with the end of the spell.
      const worn = weapon?.projectileSpeed !== undefined ? KING_WITH_BOW : u.side === 'enemy' && isSheep(u) ? AS_SHEEP : u.kind;
      if (!fig || fig.kind !== u.kind || fig.worn !== worn) {
        const was = fig;
        fig?.img.destroy();
        const skins = this.unitSkins(u.kind, u.side, worn, weapon);
        const img = this.scene.add.image(0, 0, skins.still.key);
        // Enemies come in looking at the castle; the king's men look away from it, at the enemy.
        const left = u.side === 'enemy' ? u.x > midX : u.x < midX;
        fig = {
          img, kind: u.kind, side: u.side, still: skins.still, walk: skins.walk, strike: skins.strike, pace: skins.pace, sheetFrom: null,
          version: this.artVersion,
          x: u.x, y: u.y, left, walked: 0, lungeUntil: 0, lungeX: 0, lungeY: 0, flashUntil: 0, flashTint: FLASH_TINT, tint: 0,
          recoilAt: -1e9, recoilX: 0, recoilY: 0, face: newFace(left), leapAt: -1e9, leapX: 0, leapY: 0, mark: skins.mark, lunge: skins.lunge, worn,
          healedAt: -1e9, fly: 0,
        };
        // The figure that changed its pictures on the field looks the way the one before it did.
        if (was) { fig.left = was.left; fig.face = was.face; fig.walked = was.walked; }
        this.units.set(u.id, fig);
      } else if (fig.version !== this.artVersion) {
        const skins = this.unitSkins(u.kind, u.side, worn, weapon);
        fig.still = skins.still;
        fig.walk = skins.walk;
        fig.strike = skins.strike;
        fig.pace = skins.pace;
        fig.mark = skins.mark;
        fig.lunge = skins.lunge;
        fig.sheetFrom = null;
        fig.version = this.artVersion;
      }
      const p = this.spotOf(u, prev, alpha, this.at);
      const before = prev.units.get(u.id);
      const stepX = before ? u.x - before.x : 0;
      const stepY = before ? u.y - before.y : 0;
      const far = Math.abs(stepX) + Math.abs(stepY);
      const walking = far > 0.004 && far < 2;
      fig.x = p.x;
      fig.y = p.y;

      // Which way it looks: the king where he faces, the others where they go or strike.
      const isKing = u.id === KING_ID;
      const striking = now < fig.lungeUntil;
      if (isKing) {
        fig.left = kingFacing(fig.face, now, state.king.faceX);
      } else {
        // The others look at what they attack; walking, where they go; a soldier with nothing to do, out from the castle.
        const target = u.attacking ? this.targetOf(state, u) : null;
        const idleLeft = u.soldier && u.soldier.targetUnit === null && Math.abs(u.x - midX) > 0.5 ? u.x < midX : null;
        fig.left = facing(fig.face, { now, x: u.x, stepX, walking, target, idleLeft });
      }

      // The sheet of a blow, when the art has one: begun so that its blow lands on the step the blow is dealt.
      let sheetAt: number | null = null;
      if (fig.strike && fig.pace) {
        if (fig.sheetFrom === null) {
          const into = startOnState(u, fig.pace);
          if (into !== null) fig.sheetFrom = now - into;
        }
        if (fig.sheetFrom !== null) {
          sheetAt = sheetFrame(fig.pace, now - fig.sheetFrom);
          if (sheetAt === null) fig.sheetFrom = null;
        }
      }
      const sheet = sheetAt !== null;

      // A strip of frames walks by itself; a still picture is brought to life here: a hop and a lean while walking.
      // A blow comes first, then the walk, then standing still.
      const useWalk = !sheet && walking && !striking && fig.walk !== null;
      // In the middle of a leap the leaper is at the enemy and strikes: the frames of the lunge, round the one the blow lands on.
      const lt = (now - fig.leapAt) / LEAP_MS;
      const leaping = lt >= 0 && lt < 1;
      const lungeAt = leaping && fig.lunge?.strip && lt > 0.14 && lt < 0.8
        ? Math.max(0, Math.min(fig.lunge.strip.frames - 1, Math.round((fig.lunge.hit ?? Math.floor(fig.lunge.strip.frames / 2)) - 2 + 4 * ((lt - 0.14) / 0.66))))
        : null;
      if (lungeAt !== null) {
        sheetAt = lungeAt;
      }
      const lunging = lungeAt !== null;
      const skin = lunging ? fig.lunge! : sheet ? fig.strike! : useWalk ? fig.walk! : fig.still;
      // The walk moves on by the ground covered, not by the clock (`walkAdvance`): each figure from a frame of its own, by its number.
      const walkStrip = fig.walk?.strip ?? null;
      fig.walked = walking && walkStrip ? fig.walked + walkAdvance(walkStrip, this.world.content.units[u.kind]?.speed ?? 1, Math.hypot(stepX, stepY), dt) : 0;
      const frame = lunging ? lungeAt! : sheet ? sheetAt! : !skin.strip ? undefined
        : skin === fig.walk ? ((Math.floor(fig.walked + (u.id * 137 * skin.strip.fps) / 1000) % skin.strip.frames) + skin.strip.frames) % skin.strip.frames : frameAt(skin.strip, u.id * 137);
      const phase = now / 90 + u.id * 1.7;
      const hop = walking && !useWalk && !sheet ? Math.abs(Math.sin(phase)) * 3.5 : 0;
      const lean = walking && !useWalk && !sheet ? Math.sin(phase) * 0.07 : 0;
      let lx = 0, ly = 0, tilt = 0;
      // The lunge of a still picture; a sheet shows the blow by itself. It is out at once, on the step
      // of the blow, and comes back slowly: the blow is seen where it lands.
      if (striking && !sheet) {
        const e = 1 - (fig.lungeUntil - now) / LUNGE_MS;
        const k = e < 0.15 ? e / 0.15 : 1 - (e - 0.15) / 0.85;
        lx = fig.lungeX * k * 9;
        ly = fig.lungeY * k * 9;
        tilt = (fig.left ? -1 : 1) * k * 0.18;
      } else if (!sheet && !fig.strike && u.attacking && u.cooldown > 0 && u.cooldown * STEP_MS <= WINDUP_MS) {
        // Before the blow it draws back and leans away: the blow is seen coming.
        const k = Math.min(1, 1 - ((u.cooldown - alpha) * STEP_MS) / WINDUP_MS);
        const dir = fig.left ? -1 : 1;
        lx = -dir * k * 5;
        tilt = -dir * k * 0.14;
      }
      // Standing with nothing to do, it lives: it breathes, and now and then looks the other way.
      const idle = this.quality === 'full' && !walking && !striking && !sheet;
      const breath = idle ? 1 + 0.02 * Math.sin(now / 640 + u.id * 2.1) : 1;
      let left = fig.left;
      // A look round: only by one who has nobody to look at.
      if (idle && !isKing && !u.attacking && now >= fig.face.heldUntil && (u.soldier?.targetUnit ?? null) === null && (u.enemy?.targetUnit ?? null) === null && (u.enemy?.targetSpot ?? null) === null) {
        const every = 5200 + ((u.id * 977) % 4100);
        if ((now + u.id * 1931) % every < 750) left = !left;
      }
      const scX = skin.scale, scY = skin.scale * breath;
      // Thrown back by a blow, and back at once: the whole of it — its shadow, its ring, its copy over the night — goes together.
      let rx = 0, ry = 0;
      const since = now - fig.recoilAt;
      if (since < RECOIL_MS) {
        const k = recoilAt(since / RECOIL_MS);
        rx = fig.recoilX * k;
        ry = fig.recoilY * k;
      }
      // A leap to an enemy and back: out in a bound, a moment at the enemy for the blow, and home again.
      let leapUp = 0;
      if (leaping) {
        const out = lt < 0.28 ? lt / 0.28 : lt < 0.62 ? 1 : 1 - (lt - 0.62) / 0.38;
        const k = out * out * (3 - 2 * out);
        // He lands just short of the enemy, on the side he came from.
        const dx = wx(fig.leapX) - wx(p.x), dy = wy(fig.leapY) - wy(p.y);
        const len = Math.hypot(dx, dy) || 1;
        const reach = Math.max(0, len - 26) / len;
        rx += dx * reach * k;
        ry += dy * reach * k;
        leapUp = Math.sin(Math.PI * k) * Math.min(34, len * 0.22);
      }
      const sx = wx(p.x) + rx, sy = wy(p.y) + ry;
      // One that flies hangs over its place on the ground and bobs; its shadow stays under it.
      const flies = flyers.has(u.kind);
      const fly = flies ? FLY_UP + Math.sin(now / 170 + u.id * 1.3) * 3 : 0;
      fig.fly = fly;
      const fx = sx + lx, fy = sy - hop + ly - leapUp - fly;
      const body = fig.still;
      const foot = skin.art ? Math.min(body.w * 0.78, 60) : body.w * 0.8;
      const tallOf = body.h * body.ay;

      if (skin.art) {
        this.shadow(sx, sy, flies ? foot * 0.7 : foot);
        // No long shadow from one in the air: the round one under it says how high it is.
        if (!flies) this.cast(sx, sy, foot * 0.8, tallOf * 0.75);
        if (!isKing && !flies) {
          const side = u.side === 'enemy' ? ENEMY_RING : ALLY_RING;
          this.ring(sx, sy, foot * 0.92, foot * 0.36, side, 0.5, DEPTH.decals);
          // In the dark the ring is drawn again over the night: whose man it is stays plain.
          if (dark > 0) this.ring(sx, sy + 1, foot * 0.92, foot * 0.36, side, 0.6 * dark, DEPTH.night + 1);
        }
      } else {
        this.decals.fillStyle(0x10160c, 0.3);
        this.decals.fillEllipse(sx + 2, sy + 1, body.w * 0.8, body.w * 0.32);
      }
      if (chosen.has(u.id)) this.ring(sx, sy, foot * 1.25, foot * 0.52, 0xffe07a, 0.95, dark > 0 ? DEPTH.night + 1 : DEPTH.decals);
      // The squad a press would choose: a pale ring round each of its men.
      else if (pointed.has(u.id)) this.ring(sx, sy, foot * 1.25, foot * 0.52, 0xffffff, 0.85, dark > 0 ? DEPTH.night + 1 : DEPTH.decals);

      this.wear(fig.img, skin, left, frame);
      // One that flies is over the buildings and the men, whatever stands in front of its place on the ground.
      fig.img.setPosition(fx, fy).setRotation(lean + tilt).setScale(scX, scY).setDepth(flies ? DEPTH.shots - 50 + sy * 0.01 : sy).setAlpha(1);

      // The frenzy of one who fights on: a glow round him that grows with its stage, in three pictures; where the art has none, a ring.
      const stage = frenzyLook(u.soldier?.frenzy ?? 0);
      if (stage > 0) {
        const glow = frenzy[stage - 1];
        const beat = 1 + 0.06 * Math.sin(now / (150 - stage * 25) + u.id);
        if (glow) {
          const gw = body.w * (1.25 + 0.2 * stage) * beat;
          this.stamp(glow.key).setPosition(sx, fy - tallOf * 0.45).setDisplaySize(gw, gw * (glow.h / glow.w)).setDepth(sy - 0.5).setAlpha(0.75 + 0.08 * stage);
          this.stamp(glow.key).setPosition(sx, fy - tallOf * 0.45).setDisplaySize(gw, gw * (glow.h / glow.w)).setDepth(dark > 0 ? DEPTH.night + 1.5 : sy + 0.5).setAlpha(0.35).setBlendMode(Phaser.BlendModes.ADD);
        } else {
          this.decals.lineStyle(1.5 + stage, 0xff7a2a, 0.35 + 0.15 * stage);
          this.decals.strokeEllipse(sx, sy, foot * (1.1 + 0.12 * stage) * beat, foot * 0.45 * beat);
        }
      }

      // Struck: for a moment the figure is brighter, not blank — it keeps its drawing.
      // One in the tar is dark with it, between the blows that light him up.
      const flash = now < fig.flashUntil ? fig.flashTint : 0;
      const tint = flash !== 0 ? flash : this.tar.tarred.has(u.id) ? TARRED : 0;
      if (tint !== fig.tint) {
        fig.tint = tint;
        if (tint === TARRED) fig.img.setTint(TAR_TINT).setTintMode(Phaser.TintModes.MULTIPLY);
        else if (tint !== 0) fig.img.setTint(tint).setTintMode(Phaser.TintModes.ADD);
        else fig.img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      }

      if (isKing && now < this.rushUntil && now - this.lastTrace > 28) {
        this.lastTrace = now;
        this.traces.push({ x: fx, y: fy, t0: now, left: fig.left, skin, frame: frame ?? 0 });
      }
      // A leaper leaves pale prints of itself along the bound.
      if (leaping && this.traces.length < 60) this.traces.push({ x: fx, y: fy, t0: now - 120, left, skin, frame: frame ?? 0 });
      // A borrowed picture: a small pennant of the kind's own colour over the head.
      if (fig.mark !== null) {
        const my = fy - body.h * body.ay - 4;
        this.bars.fillStyle(0x1a120c, 0.9);
        this.bars.fillTriangle(sx - 6.5, my - 7.5, sx + 6.5, my - 7.5, sx, my + 4.5);
        this.bars.fillStyle(fig.mark, 1);
        this.bars.fillTriangle(sx - 4.5, my - 6, sx + 4.5, my - 6, sx, my + 2);
      }

      // Behind a building it is still seen: drawn again, pale, over what covers it.
      // Everything over the head — the bar, the marks — goes up with one that flies.
      const tall = body.h * body.ay + fly;
      const hidden = !flies && this.isHidden(sx, sy, body.w, tall);
      // In the dark, away from the fires, the figure is drawn once more over the night, in its own
      // colours and as solid as by day: the night darkens the ground, not the men on it. Near a fire
      // the fire's light shows it, and behind a lit building it stays behind.
      if (dark > 0.02 && !hidden) {
        const a = dark * (1 - Math.min(1, this.litAt(sx, sy - tall * 0.35) / LIT_ENOUGH));
        if (a > 0.04 && (flies || !this.behindBuilding(sx, sy, body.w, tall))) {
          const top = this.nightFigure(skin.key, frame);
          this.wear(top, skin, left, frame);
          top.setPosition(fx, fy).setRotation(lean + tilt).setScale(scX, scY).setDepth(DEPTH.night + 2 + sy * 0.01).setAlpha(a);
          if (tint === TARRED) top.setTint(TAR_TINT).setTintMode(Phaser.TintModes.MULTIPLY);
          else if (tint !== 0) top.setTint(tint).setTintMode(Phaser.TintModes.ADD);
          else top.setTint(NIGHT_FIGURE).setTintMode(Phaser.TintModes.MULTIPLY);
        }
      }
      if (hidden) {
        const ghost = this.stamp(skin.key, frame);
        this.wear(ghost, skin, left, frame);
        ghost.setPosition(fx, fy).setRotation(lean + tilt).setScale(scX, scY).setDepth(DEPTH.ghost).setAlpha(isKing ? 0.62 : 0.5);
        const ring = isKing ? 0xffd24a : u.side === 'enemy' ? ENEMY_RING : ALLY_RING;
        this.ring(sx, sy, foot * 1.1, foot * 0.44, ring, isKing ? 0.95 : 0.7, DEPTH.bars);
      }

      if (isKing || u.hp < u.maxHp) {
        const w = isKing ? 44 : Math.min(40, Math.max(24, body.w * 0.8));
        const color = isKing ? 0xf1c84b : u.side === 'enemy' ? 0xe5584a : 0x6fd16a;
        this.bar(sx - w / 2, sy - tall - (isKing ? 12 : 8), w, isKing ? 6 : 4, u.hp / u.maxHp, color);
      }
      // «Знамя»: a soldier who fights within the king's reach wears a small pennant by his head.
      if (banner !== null && u.soldier !== null && u.side !== 'enemy' && Math.hypot(u.x - banner.x, u.y - banner.y) <= banner.r) {
        const px = sx + 11, py = sy - tall - 2;
        this.bars.fillStyle(0x1a120c, 0.9);
        this.bars.fillRect(px - 1.5, py - 11, 3, 14);
        this.bars.fillTriangle(px + 1, py - 12, px + 12, py - 7.5, px + 1, py - 3);
        this.bars.fillStyle(0xffd24a, 1);
        this.bars.fillTriangle(px + 1.5, py - 10.5, px + 9.5, py - 7.5, px + 1.5, py - 4.5);
      }
      // Just mended by a cleric: the mark of it over the head for a moment, rising a little as it goes.
      if (now - fig.healedAt < HEALED_MS && marks.heal) {
        const k = (now - fig.healedAt) / HEALED_MS;
        this.stamp(marks.heal.key).setPosition(sx + 15, sy - tall - 6 - 10 * k).setDisplaySize(20, 20 * (marks.heal.h / marks.heal.w))
          .setDepth(DEPTH.bars + 1).setAlpha(k < 0.6 ? 1 : (1 - k) / 0.4);
      }
      // What holds a unit for a while is marked over its head: the slowed and the stunned are told apart at a glance.
      if (u.effects.length > 0) {
        const my = sy - tall - 18;
        let slowed = false, stunned = false, charging = false, burning = false, poisoned = false, sheep = false, blessed = false;
        for (const eff of u.effects) {
          // The king slowed by his own shot wears no mark: it would lie on his bar and read as an enemy's doing.
          if (eff.kind === "slow") slowed = !isKing;
          else if (eff.kind === "stun") stunned = true;
          else if (eff.kind === "charge") charging = true;
          else if (eff.kind === 'burn') burning = true;
          else if (eff.kind === 'poison') poisoned = true;
          else if (eff.kind === 'sheep') sheep = true;
          else if (eff.kind === 'blessed') blessed = true;
        }
        // A painted mark, where the art has one, in place of the one drawn here.
        // What burns in the tar is slowed by it too: the flame alone says so, a pile of signs over a crowd says nothing.
        if (burning && slowed && !stunned) slowed = false;
        // One in a tar tower's tar shows it on his body in the full picture — dark, standing in tar, a flame at his
        // feet if he burns of it: the signs over his head would only drown that. The lighter picture has no such
        // signs but the dark, and keeps the marks; so does a burning that is not the tar's.
        if (this.quality === 'full' && this.tar.tarred.has(u.id)) {
          slowed = false;
          if (this.tar.burning.has(u.id)) burning = false;
        }
        // The painted marks stand in a row over the head, about its middle: one alone is in the middle.
        const row = this.markRow;
        row.length = 0;
        if (stunned && marks.stun) { row.push(marks.stun); stunned = false; slowed = false; }
        else if (slowed && !stunned && marks.slow) { row.push(marks.slow); slowed = false; }
        if (burning && marks.burn) { row.push(marks.burn); burning = false; }
        if (poisoned && marks.poison) { row.push(marks.poison); poisoned = false; }
        // A sheep that wears a sheep's pictures needs no sign; one the art has no picture for is told by the mark.
        if (sheep && fig.worn !== AS_SHEEP && marks.sheep) row.push(marks.sheep);
        for (let i = 0; i < row.length; i += 1) this.paintMark(row[i], sx + (i - (row.length - 1) / 2) * 26, my);
        if (stunned) {
          // Three stars going round: stunned, it neither walks nor strikes.
          const g = this.bars;
          for (let i = 0; i < 3; i += 1) {
            const a = now / 220 + (i * Math.PI * 2) / 3;
            const px = sx + Math.cos(a) * 11, py = my + Math.sin(a) * 4;
            g.fillStyle(0x3a2a1c, 0.9);
            g.fillCircle(px, py, 4.2);
            g.fillStyle(0xffe07a, 1);
            g.fillCircle(px, py, 2.8);
          }
        } else if (slowed) {
          // Two blue chevrons pointing down: slowed.
          const g = this.bars;
          for (let i = 0; i < 2; i += 1) {
            const cy = my - 3 + i * 6;
            g.lineStyle(4.5, 0x14213f, 0.9);
            g.lineBetween(sx - 6, cy - 3, sx, cy + 2);
            g.lineBetween(sx, cy + 2, sx + 6, cy - 3);
            g.lineStyle(2.4, 0x8fd0ff, 1);
            g.lineBetween(sx - 6, cy - 3, sx, cy + 2);
            g.lineBetween(sx, cy + 2, sx + 6, cy - 3);
          }
        }
        if (burning) {
          // A small flame at its shoulder, flickering: it burns.
          const g = this.bars;
          const bx = sx - 13, by = my + 2, f = 1 + 0.25 * Math.sin(now / 70 + u.id);
          g.fillStyle(0x3a1a08, 0.85);
          g.fillTriangle(bx - 6, by + 4, bx + 6, by + 4, bx, by - 11 * f);
          g.fillStyle(0xff8a1f, 1);
          g.fillTriangle(bx - 4.5, by + 3, bx + 4.5, by + 3, bx, by - 9 * f);
          g.fillStyle(0xffe07a, 1);
          g.fillTriangle(bx - 2.2, by + 3, bx + 2.2, by + 3, bx, by - 4 * f);
        }
        if (poisoned) {
          // Green drops falling at its other shoulder: poisoned.
          const g = this.bars;
          for (let i = 0; i < 2; i += 1) {
            const fall = ((now / 420 + i * 0.5 + u.id * 0.13) % 1);
            const px = sx + 11 + i * 6, py = my - 5 + fall * 9;
            g.fillStyle(0x12300f, 0.9);
            g.fillCircle(px, py, 3.6);
            g.fillStyle(0x7be04a, 1);
            g.fillCircle(px, py, 2.4);
          }
        }
        if (blessed) {
          // Under a cleric's blessing: a small gold diamond at the shoulder, still and plain — it is on
          // half the army at once and must not shout.
          const g = this.bars;
          const bx = sx - 12, by = sy - tall * 0.78;
          g.fillStyle(0x3a2a0c, 0.85);
          g.fillTriangle(bx - 5.5, by, bx, by - 7, bx + 5.5, by);
          g.fillTriangle(bx - 5.5, by, bx, by + 7, bx + 5.5, by);
          g.fillStyle(0xffd86a, 1);
          g.fillTriangle(bx - 3.6, by, bx, by - 4.8, bx + 3.6, by);
          g.fillTriangle(bx - 3.6, by, bx, by + 4.8, bx + 3.6, by);
        }
        if (charging) {
          // A soldier in his dash: pale streaks behind him.
          const g = this.bars;
          const back = left ? 1 : -1;
          g.lineStyle(2.5, 0xfff6d8, 0.7);
          for (let i = 0; i < 3; i += 1) {
            const ly = sy - tall * (0.3 + 0.22 * i);
            g.lineBetween(sx + back * 12, ly, sx + back * (26 + 6 * (i % 2)), ly);
          }
        }
      }
    }

    for (const [id, fig] of this.units) {
      if (seen.has(id)) continue;
      // Gone: the figure stays for a moment. If it was killed, the news comes with this frame's events, and it falls.
      fig.img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
      const thrown = now - fig.recoilAt < 600 && Math.abs(fig.recoilX) > 0.5 ? Math.sign(fig.recoilX) : fig.left ? 1 : -1;
      // Killed in the middle of a leap, he falls where he stood in the battle, not at the enemy he was drawn at.
      if (now - fig.leapAt < LEAP_MS) fig.img.setPosition(wx(fig.x), wy(fig.y));
      this.fading.push({ img: fig.img, id, t0: now, x: fig.img.x, y: fig.img.y, corpse: false, side: thrown, heavy: HEAVY.has(fig.kind) });
      this.units.delete(id);
    }

    this.drawHolds(state, now);
    this.drawTar(state, now);

    // The traces of the king's rush: pale prints of him along the way.
    if (this.traces.length > 0) this.traces = this.traces.filter((t) => now - t.t0 < 260);
    for (const t of this.traces) {
      const k = 1 - (now - t.t0) / 260;
      const img = this.stamp(t.skin.key, t.skin.strip ? t.frame : undefined);
      this.wear(img, t.skin, t.left, t.skin.strip ? t.frame : undefined);
      img.setPosition(t.x, t.y).setScale(t.skin.scale).setDepth(t.y - 1).setAlpha(0.5 * k).setBlendMode(Phaser.BlendModes.ADD);
    }
  }

  /** A line of the holding: dark under, gold over; whole for the hand that is struck, broken for the others. */
  private tether(x1: number, y1: number, x2: number, y2: number, whole: boolean, alpha: number): void {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 1) return;
    const dash = whole ? len : 7, gap = whole ? 0 : 5;
    for (const [w, color, a] of [[whole ? 5 : 4, 0x1e140a, 0.5 * alpha], [whole ? 2.5 : 2, HOLD_GOLD, alpha]] as const) {
      this.fx.lineStyle(w, color, a);
      for (let d = 0; d < len; d += dash + gap) {
        const e = Math.min(len, d + dash);
        this.fx.lineBetween(x1 + ((x2 - x1) * d) / len, y1 + ((y2 - y1) * d) / len, x1 + ((x2 - x1) * e) / len, y1 + ((y2 - y1) * e) / len);
      }
    }
  }

  /**
   * The holding of a land of the march, read from the enemies each frame: a gold ring under the one
   * held, always; a tether from every hand that holds it — strong for the squads chosen or pointed at,
   * faint for the rest; the hands of a blade as pips over him, for those squads or with the notes on.
   * What was held a frame ago and is not now fades with a flash of its ring.
   */
  private drawHolds(state: GameState, now: number): void {
    this.holdsNow.length = 0;
    this.handsNow.length = 0;
    const held = new Map<number, { x: number; y: number; from: { x: number; y: number }[] }>();
    const used = new Map<number, number>();
    const up = CELL_H * 0.45;
    for (const e of state.units) {
      const by = e.enemy?.pinnedBy;
      if (by === undefined || by.length === 0 || e.hp <= 0) continue;
      const at = this.units.get(e.id);
      if (!at) continue;
      const fig = { x: wx(at.x), y: wy(at.y) };
      const pulse = 0.85 + 0.15 * Math.sin(now / 260);
      this.fx.fillStyle(HOLD_GOLD, 0.12);
      this.fx.fillEllipse(fig.x, fig.y, CELL_W * 0.84, CELL_H * 0.4);
      this.fx.lineStyle(2.5, HOLD_GOLD, 0.95 * pulse);
      this.fx.strokeEllipse(fig.x, fig.y, CELL_W * 0.84, CELL_H * 0.4);
      const from: { x: number; y: number }[] = [];
      let strong = false, reach = 0;
      by.forEach((id, i) => {
        used.set(id, (used.get(id) ?? 0) + 1);
        const man = this.units.get(id);
        if (!man) return;
        const blade = { x: wx(man.x), y: wy(man.y) };
        reach = Math.max(reach, Math.hypot(man.x - at.x, man.y - at.y));
        const mine = this.chosen.has(id) || this.pointed.has(id);
        strong ||= mine;
        // Two hands of one blade on one enemy are one line.
        if (by.indexOf(id) !== i) return;
        this.tether(blade.x, blade.y - up, fig.x, fig.y - up, i === 0, mine ? 1 : HOLD_FAINT);
        from.push({ x: blade.x, y: blade.y - up });
      });
      this.fx.fillStyle(HOLD_GOLD, strong ? 1 : 0.6);
      this.fx.fillCircle(fig.x, fig.y - up, 3.5);
      held.set(e.id, { x: fig.x, y: fig.y, from });
      this.holdsNow.push({ enemy: e.id, hands: by.length, strong, reach });
    }
    // Let go: the tether fades, the ring opens and is gone.
    for (const [id, was] of this.heldLast) if (!held.has(id)) this.letGo.push({ ...was, t0: now });
    this.heldLast = held;
    if (this.letGo.length > 0) this.letGo = this.letGo.filter((g) => now - g.t0 < HOLD_FADE_MS);
    for (const g of this.letGo) {
      const k = 1 - (now - g.t0) / HOLD_FADE_MS;
      for (const f of g.from) this.tether(f.x, f.y, g.x, g.y - up, true, 0.6 * k);
      this.fx.lineStyle(2 + 2 * k, 0xfff3c4, k);
      this.fx.strokeEllipse(g.x, g.y, CELL_W * (0.84 + 0.5 * (1 - k)), CELL_H * (0.4 + 0.24 * (1 - k)));
    }
    // The hands of a blade: one pip a hand, full when it holds.
    if (!this.world.land.pinning && used.size === 0) return;
    const units = this.world.content.units;
    for (const u of state.units) {
      const hands = u.soldier && u.hp > 0 ? units[u.kind]?.pins ?? 0 : 0;
      if (hands <= 0 || !(this.showHands || this.chosen.has(u.id) || this.pointed.has(u.id))) continue;
      const at = this.units.get(u.id);
      if (!at) continue;
      const fig = { x: wx(at.x), y: wy(at.y) };
      const busy = used.get(u.id) ?? 0;
      const y = fig.y - CELL_H * 1.5;
      for (let i = 0; i < hands; i += 1) {
        const x = fig.x + (i - (hands - 1) / 2) * 11;
        this.fx.fillStyle(0x1e140a, 0.75);
        this.fx.fillCircle(x, y, 5);
        this.fx.fillStyle(i < busy ? HOLD_GOLD : 0x6b6257, 1);
        this.fx.fillCircle(x, y, 3.5);
      }
      this.handsNow.push({ soldier: u.id, hands, used: busy });
    }
  }

  /**
   * Those who are gone. The killed drop — they topple over and settle — then lie darkened and at last
   * fade; the fall is drawn over the night, the lying under it. The others fade where they stood.
   */
  private drawFallen(now: number): void {
    if (this.fading.length === 0) return;
    // A restart or a long fast-forward must not leave a crowd of shades.
    while (this.fading.length > FALLEN_MAX) this.fading.shift()!.img.destroy();
    const lie = this.quality === 'full' ? LIE_MS : LIE_REDUCED_MS;
    this.fading = this.fading.filter((f) => {
      const age = now - f.t0;
      if (f.left) {
        // Flown away: up and off, growing pale. No body is left.
        const t = age / FLY_AWAY_MS;
        if (t >= 1) {
          f.img.destroy();
          return false;
        }
        f.img.setAlpha(1 - t * t).setPosition(f.x + f.side * t * 60, f.y - t * t * 150).setDepth(DEPTH.shots - 40);
        return true;
      }
      if (!f.corpse) {
        const t = age / 420;
        if (t >= 1) {
          f.img.destroy();
          return false;
        }
        f.img.setAlpha(1 - t).setPosition(f.x, f.y + t * 5).setRotation((f.img.flipX ? 1 : -1) * t * 0.5).setTint(0xb0a0a0);
        return true;
      }
      if (age >= FALL_MS + lie + FADE_MS) {
        f.img.destroy();
        return false;
      }
      const pose = fallPose(age / FALL_MS);
      const falling = age < FALL_MS;
      const alpha = age > FALL_MS + lie ? 1 - (age - FALL_MS - lie) / FADE_MS : 1;
      if (f.heavy) f.img.setRotation(f.side * pose.turn * 0.12).setPosition(f.x, f.y + pose.drop * 8);
      else f.img.setRotation(f.side * pose.turn * FALL_TURN).setPosition(f.x + f.side * pose.turn * 3, f.y + pose.drop * 3);
      f.img.setAlpha(alpha * (falling ? 1 : FALLEN_ALPHA)).setDepth(falling ? DEPTH.night + 3 : f.y - 6);
      // It darkens as it comes to rest.
      f.img.setTint(falling ? 0xffffff : FALLEN_TINT).setTintMode(Phaser.TintModes.MULTIPLY);
      return true;
    });
  }

  private bar(x: number, y: number, w: number, h: number, share: number, color: number): void {
    const k = Math.min(1, Math.max(0, share));
    // Seen from afar, a bar keeps a size the eye can read: it grows about its middle, upwards.
    const m = this.farUp;
    if (m > 1) {
      x -= (w * (m - 1)) / 2;
      y -= h * (m - 1);
      w *= m;
      h *= m;
    }
    this.bars.fillStyle(0x1a120c, 0.85);
    this.bars.fillRect(x - 1.5, y - 1.5, w + 3, h + 3);
    this.bars.fillStyle(0x4a3a30, 1);
    this.bars.fillRect(x, y, w, h);
    this.bars.fillStyle(color, 1);
    this.bars.fillRect(x, y, w * k, h);
  }

  /** Shots fly in an arc: an arrow low and fast, a stone high, with its shadow running under it. */
  private drawShots(state: GameState, prev: PrevPositions, alpha: number): void {
    const live = this.liveShots;
    live.clear();
    this.fireStones = 0;
    this.stonesWaiting = 0;
    this.igniters = state.phase === 'night' ? igniters(state, this.world) : NO_SPOTS;
    for (const s of state.projectiles) {
      live.add(s.id);
      const before = prev.projectiles.get(s.id);
      let x = before ? lerp(before.x, s.x, alpha) : s.x;
      let y = before ? lerp(before.y, s.y, alpha) : s.y;
      let start = this.shotStarts.get(s.id);
      if (!start) {
        start = before ? { x: before.x, y: before.y } : { x: s.x, y: s.y };
        this.shotStarts.set(s.id, start);
        // The stone of an engine with a sheet of its shot: the engine begins its throw now, and the stone is
        // seen from the frame its arm lets go — then it flies the faster, to land on the battle's own step.
        const from = s.source.spotId !== undefined ? state.buildings[s.source.spotId] : undefined;
        const sheet = from && isStanding(from) ? this.shotSheet(from) : null;
        if (sheet?.strip && from) {
          // The shot was loosed within the step before the first frame that shows it.
          this.towerShots.set(from.spotId, this.simNow - Math.min(1, alpha));
          const flightMs = (Math.hypot(s.toX - start.x, s.toY - start.y) / Math.max(1e-6, s.speed)) * STEP_MS;
          const waitMs = ((sheet.hit ?? 0) / sheet.strip.fps) * 1000;
          this.lateStones.set(s.id, flightMs > 0 ? Math.min(0.6, waitMs / flightMs) : 0);
        }
      }
      const total = Math.hypot(wx(s.toX - start.x), wy(s.toY - start.y)) || 1;
      const left = Math.hypot(wx(s.toX - x), wy(s.toY - y));
      let t = Math.min(1, Math.max(0, 1 - left / total));
      const wait = this.lateStones.get(s.id);
      if (wait !== undefined && wait > 0) {
        if (t < wait) { this.stonesWaiting += 1; continue; }
        t = (t - wait) / (1 - wait);
        x = lerp(start.x, s.toX, t);
        y = lerp(start.y, s.toY, t);
      }
      // A mage's fireball flies as an arrow does, in its own picture.
      const fireball = s.look === 'fireball' || this.bolts.get(s.id) === 'fireball';
      const bolt = fireball ? this.artSkin(FX_KEYS.bolt, false) : null;
      const stone = s.splash > 0 && !fireball;
      const lift = Math.min(stone ? 110 : 34, total * (stone ? 0.34 : 0.12));
      // It leaves from the height of a hand or a tower's top and comes down to the height of a chest — of one that flies, where it flies.
      const aimed = this.units.get(s.targetId);
      const height = lerp(stone ? 44 : 30, 12 + (aimed?.fly ?? 0), t) + 4 * lift * t * (1 - t);
      const dx = wx(s.toX - x), dy = wy(s.toY - y);
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len - (4 * lift * (1 - 2 * t)) / total;
      const ul = Math.hypot(ux, uy) || 1;
      const px = wx(x), py = wy(y) - height;
      this.decals.fillStyle(0x10160c, 0.28);
      if (fireball && !bolt) {
        // No picture of it yet: a ball of fire drawn here.
        this.decals.fillEllipse(wx(x), wy(y), 12, 5);
        this.shots.fillStyle(0xffe08a, 0.35);
        this.shots.fillCircle(px, py, s.sheep !== undefined ? 15 : 11);
        this.shots.fillStyle(0xff8a2a, 1);
        this.shots.fillCircle(px, py, 6.5);
        this.shots.fillStyle(0xfff1a8, 1);
        this.shots.fillCircle(px, py, 3);
      } else if (bolt) {
        this.decals.fillEllipse(wx(x), wy(y), 12, 5);
        // The charged one, that makes a sheep, is larger and wears a ring of light: told from the other two in flight.
        const charged = s.sheep !== undefined;
        const k = charged ? 1.45 : 1;
        if (charged) {
          this.shots.lineStyle(2.5, 0xfff1a8, 0.85);
          this.shots.strokeCircle(px, py, 15);
          this.shots.fillStyle(0xfff1a8, 0.22);
          this.shots.fillCircle(px, py, 15);
        }
        this.stamp(bolt.key).setPosition(px, py).setDisplaySize(bolt.w * k, bolt.h * k).setRotation(Math.atan2(uy, ux))
          .setDepth(DEPTH.shots + 1).setBlendMode(Phaser.BlendModes.ADD);
        this.stamp(bolt.key).setPosition(px, py).setDisplaySize(bolt.w * k, bolt.h * k).setRotation(Math.atan2(uy, ux)).setDepth(DEPTH.shots + 2);
      } else if (stone && s.source.spotId !== undefined && this.igniters.has(s.source.spotId)) {
        // A stone of fire: it glows, and leaves fire behind it in the air.
        this.fireStones += 1;
        this.fireShots.add(s.id);
        this.decals.fillEllipse(wx(x), wy(y), 16, 7);
        const ax = ux / ul, ay = uy / ul;
        const rock = this.fireSkin('firestone');
        if (rock) {
          // The art's stone, turned the way it flies, with its own light laid over it.
          this.shots.fillStyle(0xff8a1f, 0.28);
          this.shots.fillCircle(px, py, 16);
          this.stamp(rock.key).setOrigin(rock.ax, rock.ay).setPosition(px, py).setScale(rock.scale * 1.15).setRotation(Math.atan2(ay, ax)).setDepth(DEPTH.night + 7);
          this.stamp(rock.key).setOrigin(rock.ax, rock.ay).setPosition(px, py).setScale(rock.scale * 1.15).setRotation(Math.atan2(ay, ax)).setDepth(DEPTH.night + 8).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.6);
          continue;
        }
        for (let i = 4; i >= 1; i -= 1) {
          this.shots.fillStyle(i > 2 ? 0xff5a14 : 0xffa030, 0.16 + 0.1 * (4 - i));
          this.shots.fillCircle(px - ax * i * 9, py - ay * i * 9, 9 - i * 1.4);
        }
        this.shots.fillStyle(0xff8a1f, 0.4);
        this.shots.fillCircle(px, py, 14);
        this.shots.fillStyle(0x2a1208, 1);
        this.shots.fillCircle(px, py, 7.5);
        this.shots.fillStyle(0xff7a1a, 1);
        this.shots.fillCircle(px, py, 6);
        this.shots.fillStyle(0xffe07a, 1);
        this.shots.fillCircle(px - 1.5, py - 1.5, 3);
      } else if (stone) {
        this.decals.fillEllipse(wx(x), wy(y), 16, 7);
        this.shots.fillStyle(0x1f1a17, 1);
        this.shots.fillCircle(px, py, 7.5);
        this.shots.fillStyle(0x6f675f, 1);
        this.shots.fillCircle(px, py, 6);
        this.shots.fillStyle(0xb8aea2, 1);
        this.shots.fillCircle(px - 2, py - 2, 2.6);
      } else {
        this.decals.fillEllipse(wx(x), wy(y), 10, 4);
        const ax = ux / ul, ay = uy / ul;
        // The trail it leaves in the air: longer and brighter in the dark.
        const glow = 0.24 + 0.3 * this.night;
        this.shots.lineStyle(4, 0xfff4d0, glow * 0.6);
        this.shots.lineBetween(px - ax * 16, py - ay * 16, px - ax * 58, py - ay * 58);
        this.shots.lineStyle(2, 0xffffff, glow);
        this.shots.lineBetween(px - ax * 16, py - ay * 16, px - ax * 40, py - ay * 40);
        this.shots.lineStyle(4.6, 0x2a1c12, 0.95);
        this.shots.lineBetween(px + ax * 2, py + ay * 2, px - ax * 21, py - ay * 21);
        this.shots.lineStyle(2.4, 0xf8e9b8, 1);
        this.shots.lineBetween(px, py, px - ax * 19, py - ay * 19);
        // The head and the feathers.
        this.shots.fillStyle(0xdfe6ee, 1);
        this.shots.fillTriangle(px + ax * 6, py + ay * 6, px - ax * 2 - ay * 3.4, py - ay * 2 + ax * 3.4, px - ax * 2 + ay * 3.4, py - ay * 2 - ax * 3.4);
        this.shots.lineStyle(4.2, 0xffffff, 0.92);
        this.shots.lineBetween(px - ax * 16, py - ay * 16, px - ax * 21, py - ay * 21);
      }
    }
    for (const id of this.shotStarts.keys()) if (!live.has(id)) { this.shotStarts.delete(id); this.lateStones.delete(id); }
  }

  /** Marks on the ground: the spot under the pointer, the spot whose card is open, the posts of the chosen squads. */
  private drawMarks(state: GameState, world: World, now: number): void {
    const frame = (id: string, color: number, width: number, a: number): void => {
      const r = footprintOf(world, id);
      if (!r) return;
      this.plates.lineStyle(width, color, a);
      this.plates.strokeRect(wx(r.x) + 2, wy(r.y) + 2, wx(r.w) - 4, wy(r.h) - 4);
    };
    if (this.hover && this.hover !== this.focus) frame(this.hover, 0xffffff, 2.5, 0.8);
    if (this.focus) frame(this.focus, 0xffd24a, 4, 0.75 + 0.25 * Math.sin(now / 200));
    if (this.guide && state.phase === 'day') {
      const g = this.guide;
      const pulse = 0.5 + 0.5 * Math.sin(now / 260);
      const grow = 3 + 3 * pulse;
      this.plates.lineStyle(5, 0x2a1c12, 0.55);
      this.plates.strokeRect(wx(g.x) - grow, wy(g.y) - grow, wx(g.w) + grow * 2, wy(g.h) + grow * 2);
      this.plates.lineStyle(3, 0xffd24a, 0.65 + 0.35 * pulse);
      this.plates.strokeRect(wx(g.x) - grow, wy(g.y) - grow, wx(g.w) + grow * 2, wy(g.h) + grow * 2);
      // An arrow over it, bobbing, pointing down.
      const ax = wx(g.x + g.w / 2);
      const ay = wy(g.y) - 10 - 14 * pulse;
      this.bars.fillStyle(0x2a1c12, 0.9);
      this.bars.fillTriangle(ax - 26, ay - 36, ax + 26, ay - 36, ax, ay + 4);
      this.bars.fillRect(ax - 11, ay - 74, 22, 40);
      this.bars.fillStyle(0xffd24a, 1);
      this.bars.fillTriangle(ax - 20, ay - 33, ax + 20, ay - 33, ax, ay - 3);
      this.bars.fillRect(ax - 7, ay - 70, 14, 38);
    }

    for (const spotId of this.selection) {
      if (!Object.hasOwn(state.squads, spotId)) continue;
      const post = state.squads[spotId].post;
      // A small flag where the squad stands.
      const x = wx(post.x), y = wy(post.y);
      this.bars.lineStyle(2.5, 0x3a2a1c, 1);
      this.bars.lineBetween(x, y, x, y - 26);
      this.bars.fillStyle(0xffd24a, 1);
      this.bars.fillTriangle(x + 1, y - 26, x + 15, y - 21, x + 1, y - 15);
    }
  }

  /* ---------- marks in the space of the screen ---------- */

  /** A point of the screen, in the units the scene draws in. */
  private atScreen(sx: number, sy: number): Point {
    const c = this.rig.screenToWorld(sx, sy);
    return { x: wx(c.x), y: wy(c.y) };
  }

  private nameBoxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
  private badgeList: { id: string; x: number; y: number }[] = [];
  private badgesAt = -1;

  /** Where the badges of the empty spots stand on the screen, read once a frame; the names of the frame begin anew with it. */
  private emptyBadges(state: GameState, world: World, now: number): readonly { id: string; x: number; y: number }[] {
    if (this.badgesAt !== now) {
      this.badgesAt = now;
      this.nameBoxes = [];
      this.badgeList = [];
      for (const spot of world.land.spots) {
        if (Object.hasOwn(state.buildings, spot.id)) continue;
        const r = footprintOf(world, spot.id);
        if (!r) continue;
        const at = this.screenOf(r.x + r.w / 2, r.y + r.h / 2);
        this.badgeList.push({ id: spot.id, x: at.x, y: at.y - 10 * Math.min(1.7, Math.max(1, 0.8 / this.rig.cam.scale)) });
      }
    }
    return this.badgeList;
  }

  /** Whether the land is seen from side to side: the look of «Вся карта». */
  private wholeInSight(): boolean {
    const land = this.world.land, vp = this.rig.viewport;
    const a = this.rig.worldToScreen(0, land.height / 2), b = this.rig.worldToScreen(land.width, land.height / 2);
    return a.x >= -vp.w * 0.06 && b.x <= vp.w * 1.06;
  }

  private screenOf(x: number, y: number): Point {
    return this.rig.worldToScreen(x, y);
  }

  /** An arrowhead at a point of the screen, `size` points long whatever the zoom. */
  private arrow(sx: number, sy: number, angle: number, size: number, color: number, alpha: number): void {
    const k = 1 / this.rig.cam.scale;
    const p = this.atScreen(sx, sy);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const tip = { x: p.x + cos * size * 0.5 * k, y: p.y + sin * size * 0.5 * k };
    const back = { x: p.x - cos * size * 0.5 * k, y: p.y - sin * size * 0.5 * k };
    const half = size * 0.48 * k;
    const g = this.marks;
    g.fillStyle(0x1a0f0a, alpha * 0.85);
    g.fillTriangle(
      tip.x + cos * 3 * k, tip.y + sin * 3 * k,
      back.x - sin * (half + 3 * k) - cos * 2 * k, back.y + cos * (half + 3 * k) - sin * 2 * k,
      back.x + sin * (half + 3 * k) - cos * 2 * k, back.y - cos * (half + 3 * k) - sin * 2 * k,
    );
    g.fillStyle(color, alpha);
    g.fillTriangle(tip.x, tip.y, back.x - sin * half, back.y + cos * half, back.x + sin * half, back.y - cos * half);
  }

  /** A short text at a point of the screen, the same size whatever the zoom. */
  private label(text: string, sx: number, sy: number, color: string, scale = 1, alpha = 1): void {
    let t = this.labels[this.labelsUsed];
    if (!t) {
      t = this.scene.add.text(0, 0, '', {
        fontFamily: '"Trebuchet MS", "Segoe UI", "DejaVu Sans", Arial, sans-serif',
        fontStyle: 'bold',
        fontSize: '32px',
        stroke: '#1a0f0a',
        strokeThickness: 8,
      }).setOrigin(0.5, 0.5).setDepth(DEPTH.text);
      this.labels.push(t);
    }
    const i = this.labelsUsed;
    this.labelsUsed += 1;
    const p = this.atScreen(sx, sy);
    // Drawn at twice the size and shown at half, so that it stays sharp.
    const size = (this.rig.viewport.h <= 500 ? 0.5 : 0.7) * scale;
    // The text is drawn anew only when it says something else: every writing of it is a picture made afresh.
    if (this.labelText[i] !== text) {
      this.labelText[i] = text;
      t.setText(text);
    }
    if (this.labelColor[i] !== color) {
      this.labelColor[i] = color;
      t.setColor(color);
    }
    t.setVisible(true).setPosition(p.x, p.y).setScale(size / this.rig.cam.scale).setAlpha(alpha);
  }

  /** How many enemies come through each gate tonight. */
  private gatesTonight(state: GameState, world: World): { gateId: string; count: number; enemies: { enemy: string; count: number }[] }[] {
    if (this.scoutedSeed !== state.seed || this.scoutedDay !== state.day || this.scoutedPhase !== state.phase) {
      this.scoutedSeed = state.seed;
      this.scoutedDay = state.day;
      this.scoutedPhase = state.phase;
      const gates: { gateId: string; count: number; enemies: { enemy: string; count: number }[] }[] = [];
      if (state.phase === 'day') {
        for (const row of scout(state, world)) {
          const g = gates.find((x) => x.gateId === row.gateId);
          if (g) {
            g.count += row.count;
            g.enemies.push({ enemy: row.enemy, count: row.count });
          } else gates.push({ gateId: row.gateId, count: row.count, enemies: [{ enemy: row.enemy, count: row.count }] });
        }
      }
      this.scouted = gates;
    }
    return this.scouted;
  }

  /**
   * By day: an arrow at every gate the enemy comes through tonight, with their number. By night:
   * arrows at the edge of the screen towards enemies out of sight, and marks for buildings under attack.
   */
  /**
   * The ways of those that fly tonight, where they are not the road (`LaneDef.flight`): a dashed line
   * over the land from the gate to the castle, in the gate's colour, creeping towards the castle; brighter
   * while its gate is pointed at in the scouts' list.
   */
  private drawFlights(state: GameState, world: World, now: number): void {
    this.flightsNow.length = 0;
    if (world.flights.size === 0) return;
    const units = world.content.units;
    for (const g of this.gatesTonight(state, world)) {
      const air = world.flights.get(g.gateId)?.def.flight;
      if (!air || air.length < 2 || !g.enemies.some((e) => units[e.enemy]?.behaviour === 'flyer')) continue;
      const pointed = this.pulsed !== null && this.pulsed.gateId === g.gateId && now - this.pulsed.t0 < 2400;
      const tint = this.tintOf(g.gateId);
      // As thick on the screen whatever the zoom: seen on the whole land too.
      const z = Math.max(1, 1 / this.rig.cam.scale);
      const DASH = 14 * z, GAP = 10 * z, creep = ((now / 45) * z) % (DASH + GAP);
      for (let i = 0; i + 1 < air.length; i += 1) {
        const x0 = wx(air[i].x), y0 = wy(air[i].y), x1 = wx(air[i + 1].x), y1 = wy(air[i + 1].y);
        const len = Math.hypot(x1 - x0, y1 - y0) || 1;
        const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
        for (let d = creep - (DASH + GAP); d < len; d += DASH + GAP) {
          const a = Math.max(0, d), b = Math.min(len, d + DASH);
          if (b <= a) continue;
          this.marks.lineStyle((pointed ? 6.5 : 5.5) * z, 0x1a120c, pointed ? 0.75 : 0.55);
          this.marks.lineBetween(x0 + ux * a, y0 + uy * a, x0 + ux * b, y0 + uy * b);
          this.marks.lineStyle((pointed ? 4 : 3) * z, tint, pointed ? 1 : 0.9);
          this.marks.lineBetween(x0 + ux * a, y0 + uy * a, x0 + ux * b, y0 + uy * b);
        }
      }
      const last = air[air.length - 1];
      this.marks.fillStyle(tint, 0.9);
      this.marks.fillCircle(wx(last.x), wy(last.y), (pointed ? 6 : 4.5) * z);
      this.flightsNow.push({ gateId: g.gateId, from: { x: air[0].x, y: air[0].y }, to: { x: last.x, y: last.y }, pointed });
    }
  }

  get flightsShown(): readonly { gateId: string; from: { x: number; y: number }; to: { x: number; y: number }; pointed: boolean }[] {
    return this.flightsNow;
  }

  private drawEdgeMarks(state: GameState, world: World, now: number): void {
    const vp = this.rig.viewport;
    const small = vp.h <= 500;
    // By night the badges of the squads stand in a row of their own under the top bar: a plate keeps clear of it.
    const squadRow = state.phase === 'night' && Object.keys(state.squads).length > 0 ? (small ? 46 : 52) : 0;
    const box: EdgeBox = edgeBox(vp, { top: insetsFor(vp).top + 22 + squadRow, side: small ? 20 : 26, bottom: small ? 20 : 26 });
    const pulse = 0.5 + 0.5 * Math.sin(now / 260);

    this.plateList.length = 0;
    this.flightsNow.length = 0;
    this.drawBanners(world, now);
    if (state.phase === 'day') {
      // Every gate the enemy comes through tonight has its plate: who comes, and how many.
      for (const g of this.gatesTonight(state, world)) this.plate(world, g.gateId, g.enemies, null, box, small, now, null, false);
      this.drawFlights(state, world, now);
      this.drawPlates();
      return;
    }
    if (state.phase !== 'night') return;

    // The next surge: at each of its gates a plate with who comes, how many, and in how many seconds.
    // While the night is young the plates of the first enemies beat — those still to come and those
    // already on their way out of sight: this is where the night begins.
    const surge = this.surge;
    const young = state.tick < OPENING_TICKS;

    // Enemies out of sight: one plate for each gate they came through, at the edge of the screen on
    // their side, in the gate's colour, with who they are.
    const far = this.farFoes;
    far.clear();
    for (const u of state.units) {
      if (u.side !== 'enemy' || u.hp <= 0 || !u.enemy) continue;
      const at = this.screenOf(u.x, u.y - 0.3);
      if (inBox(at, box)) continue;
      let bunch = far.get(u.enemy.lane);
      if (!bunch) {
        bunch = { x: 0, y: 0, n: 0, kinds: [] };
        far.set(u.enemy.lane, bunch);
      }
      bunch.x += at.x;
      bunch.y += at.y;
      bunch.n += 1;
      const kind = bunch.kinds.find((k) => k.enemy === u.kind);
      if (kind) kind.count += 1;
      else bunch.kinds.push({ enemy: u.kind, count: 1 });
    }
    // The next surge at each of its gates. A gate out of sight whose enemies are also out of sight has one
    // plate for both, not two side by side: those on their way and those to come, with the seconds left.
    const joined = new Set<string>();
    if (surge && surge.atTick > state.tick) {
      const sec = Math.ceil((surge.atTick - state.tick) / TICKS_PER_SECOND);
      for (const g of surge.gates) {
        const bunch = far.get(g.gateId);
        if (bunch && !this.gateSeen(world, g.gateId, box)) {
          const kinds = bunch.kinds.map((k) => ({ ...k }));
          for (const e of g.enemies) {
            const kind = kinds.find((k) => k.enemy === e.enemy);
            if (kind) kind.count += e.count;
            else kinds.push({ enemy: e.enemy, count: e.count });
          }
          joined.add(g.gateId);
          this.plate(world, g.gateId, kinds, sec, box, small, now, { x: bunch.x / bunch.n, y: bunch.y / bunch.n }, young);
        } else this.plate(world, g.gateId, g.enemies, sec, box, small, now, null, young && surge.first);
      }
    }
    for (const [gateId, bunch] of far) {
      if (joined.has(gateId)) continue;
      this.plate(world, gateId, bunch.kinds, null, box, small, now, { x: bunch.x / bunch.n, y: bunch.y / bunch.n }, young);
    }
    this.drawPlates();

    // Fights out of sight: crossed swords at the edge of the screen on their side, a little in from the enemies' arrows.
    const at = this.fightAt;
    at.length = 0;
    for (const f of this.fights) if (now < f.until) at.push(this.screenOf(f.x, f.y - 0.3));
    const inner: EdgeBox = edgeBox(vp, { top: insetsFor(vp).top + 22 + (small ? 34 : 44), side: small ? 84 : 108, bottom: small ? 58 : 74 });
    for (const m of edgeMarks(at.filter((p) => !inBox(p, box)), inner, small ? 50 : 70)) {
      this.swords(m.x, m.y, m.angle, small ? 30 : 38, 0.85 + 0.15 * pulse);
    }

    for (const [spotId, until] of this.alarms) {
      const r = footprintOf(world, spotId);
      const b = buildingAt(state, spotId);
      if (now > until || !r || !b || !isStanding(b)) {
        this.alarms.delete(spotId);
        continue;
      }
      const centre = this.screenOf(r.x + r.w / 2, r.y + r.h / 2);
      if (inBox(centre, box)) {
        // In sight: a red frame round its footprint.
        this.marks.lineStyle(3.5 / this.rig.cam.scale, 0xff5a3c, 0.55 + 0.45 * pulse);
        this.marks.strokeRect(wx(r.x) + 1, wy(r.y) + 1, wx(r.w) - 2, wy(r.h) - 2);
      } else {
        const e = toEdge(centre, box);
        // A dark round behind the mark: it reads over grass and over the night alike.
        const off = small ? 24 : 32;
        const back = this.atScreen(e.x - Math.cos(e.angle) * off, e.y - Math.sin(e.angle) * off);
        this.marks.fillStyle(0x20140e, 0.85);
        this.marks.fillCircle(back.x, back.y, (small ? 12 : 15) / this.rig.cam.scale);
        this.marks.lineStyle(2.5 / this.rig.cam.scale, 0xffb02e, 0.7 + 0.3 * pulse);
        this.marks.strokeCircle(back.x, back.y, (small ? 12 : 15) / this.rig.cam.scale);
        this.arrow(e.x, e.y, e.angle, small ? 26 : 34, 0xffb02e, 0.75 + 0.25 * pulse);
        this.label('!', e.x - Math.cos(e.angle) * off, e.y - Math.sin(e.angle) * off, '#ffd27a');
      }
    }
  }

  private pool(x: number, y: number, r: number, a: number): void {
    const p = this.pools[this.poolCount] ?? (this.pools[this.poolCount] = { x: 0, y: 0, r: 0, a: 0 });
    this.poolCount += 1;
    p.x = x; p.y = y; p.r = r; p.a = a;
  }

  private glow(x: number, y: number, size: number, a: number): void {
    const g = this.glows[this.glowCount] ?? (this.glows[this.glowCount] = { x: 0, y: 0, size: 0, a: 0 });
    this.glowCount += 1;
    g.x = x; g.y = y; g.size = size; g.a = a;
  }

  private chimney(x: number, y: number): void {
    const p = this.chimneys[this.chimneyCount] ?? (this.chimneys[this.chimneyCount] = { x: 0, y: 0 });
    this.chimneyCount += 1;
    p.x = x; p.y = y;
  }

  private fire(x: number, y: number): void {
    const p = this.fires[this.fireCount] ?? (this.fires[this.fireCount] = { x: 0, y: 0 });
    this.fireCount += 1;
    p.x = x; p.y = y;
  }

  /** The light of the hour and everything in the air. */
  private drawNight(state: GameState, world: World, now: number, dt: number): void {
    const n = this.night;
    const full = this.quality === 'full';
    this.poolCount = 0;
    this.glowCount = 0;
    this.chimneyCount = 0;
    this.fireCount = 0;

    for (const id of this.spotIds) {
      const b = state.buildings[id];
      if (!b) continue;
      const r = footprintOf(world, id)!;
      const skin = this.buildings.get(id)?.skin;
      const x = wx(r.x + r.w / 2), base = wy(r.y + r.h);
      const tall = skin ? skin.h * skin.ay : wy(1);
      const seed = r.x * 7 + r.y * 13;
      if (!isStanding(b)) {
        // What has been broken smoulders.
        const y = wy(r.y + r.h / 2);
        this.fire(x, y);
        this.pool(x, y, wx(1.3) * flicker(now, seed), 0.5 * flicker(now, seed + 9));
        if (full) this.glow(x, y - 6, 1.5, 0.22 * flicker(now, seed + 4));
        continue;
      }
      const f = full ? flicker(now, seed) : 1;
      // A building that will not stand much longer is burning already.
      if (b.kind !== 'wall' && b.hp < maxHp(state, world, b, this.mods) * 0.35) {
        this.fire(x + (skin ? skin.w * 0.12 : 6), base - tall * 0.55);
        if (full) this.glow(x + (skin ? skin.w * 0.12 : 6), base - tall * 0.55, 1.6, 0.2 * flicker(now, seed + 4));
      }
      if (b.kind === 'wall') {
        // A torch at each end of a wall.
        const upright = r.h > r.w;
        this.pool(upright ? x : wx(r.x) + 14, upright ? wy(r.y) + 6 : base - 30, wx(1.15) * f, 0.6 * f);
        const f2 = full ? flicker(now, seed + 31) : 1;
        this.pool(upright ? x : wx(r.x + r.w) - 14, upright ? base - 22 : base - 30, wx(1.15) * f2, 0.6 * f2);
        continue;
      }
      const w = skin ? skin.w : wx(1);
      if (b.kind === 'castle') {
        this.pool(x, base - tall * 0.3, wx(3.7) * (0.9 + 0.1 * f), 1);
        this.glow(x, base - tall * 0.4, 7, 0.14 * f);
        // Lit windows and the light in the gate.
        this.glow(x - w * 0.17, base - tall * 0.52, 0.8, 0.5 * (full ? flicker(now, seed + 2) : 1));
        this.glow(x + w * 0.17, base - tall * 0.52, 0.8, 0.5 * (full ? flicker(now, seed + 5) : 1));
        this.glow(x, base - tall * 0.2, 1.1, 0.42 * (full ? flicker(now, seed + 8) : 1));
        this.chimney(x + w * 0.2, base - tall * 0.78);
      } else if (b.kind === 'tower' && this.world.content.buildings.tower.variants.find((v) => v.id === b.variantId)?.squad) {
        // A house of an order on a tower's spot: people live in it, as in a barracks.
        this.pool(x, base - tall * 0.3, wx(1.55) * (0.9 + 0.1 * f), 0.7);
        this.glow(x, base - tall * 0.35, 2.2, 0.14 * f);
        this.glow(x, base - tall * 0.3, 0.7, 0.5 * (full ? flicker(now, seed + 2) : 1));
        this.glow(x, base - tall * 0.62, 0.6, 0.4 * (full ? flicker(now, seed + 6) : 1));
      } else if (b.kind === 'tower') {
        this.pool(x, base - tall * 0.25, wx(2.2) * (0.9 + 0.1 * f), 0.85);
        this.glow(x, base - tall * 0.72, 2.4, 0.2 * f);
      } else {
        this.pool(x, base - tall * 0.3, wx(1.55) * (0.9 + 0.1 * f), 0.7);
        this.glow(x, base - tall * 0.35, 2.2, 0.14 * f);
        if (b.kind === 'archers' || b.kind === 'infantry') {
          // Someone is awake in the barracks.
          this.glow(x - w * 0.12, base - tall * 0.34, 0.7, 0.5 * (full ? flicker(now, seed + 2) : 1));
          this.glow(x + w * 0.14, base - tall * 0.34, 0.7, 0.44 * (full ? flicker(now, seed + 6) : 1));
          this.chimney(x - w * 0.18, base - tall * 0.9);
        }
      }
    }

    // The king alone carries a light. Everyone else keeps his own colours in the dark and lights
    // nothing: a crowd of them does not brighten the ground it stands on.
    const king = this.units.get(KING_ID);
    if (king) {
      const x = wx(king.x), y = wy(king.y) - 14;
      const f = full ? flicker(now, 1) : 1;
      this.pool(x, y, wx(2.9) * (0.92 + 0.08 * f), 1);
      this.glow(x, y - 4, 3.2, 0.16 * f);
    }

    const frame = this.airFrame;
    frame.now = now;
    frame.dt = dt;
    frame.night = n;
    frame.light = lightAt(n, this.toNight);
    frame.sunrise = sunrise(n, this.toNight);
    frame.lightCount = this.poolCount;
    frame.chimneyCount = this.chimneyCount;
    frame.fireCount = this.fireCount;
    frame.quality = this.quality;
    // Where men fight the air is kept still.
    if (this.fights.length > 0) this.fights = this.fights.filter((f) => now < f.until);
    const spots = this.fightSpots;
    for (let i = 0; i < this.fights.length; i += 1) {
      const spot = spots[i] ?? (spots[i] = { x: 0, y: 0 });
      spot.x = wx(this.fights[i].x);
      spot.y = wy(this.fights[i].y);
    }
    frame.fights = spots;
    frame.fightCount = this.fights.length;
    this.air.frame(frame, this.rig);

    // A little glow in the air round the brightest fires, and in the windows.
    const up = Math.min(1, Math.max(0, (n - 0.3) / 0.6));
    const shown = up > 0.01 ? this.glowCount : 0;
    while (this.lights.length < shown) {
      this.lights.push(this.scene.add.image(0, 0, LIGHT_KEY).setDepth(DEPTH.lights).setBlendMode(Phaser.BlendModes.ADD));
    }
    for (let i = 0; i < shown; i += 1) {
      const g = this.glows[i];
      this.lights[i].setVisible(true).setPosition(g.x, g.y).setDisplaySize(g.size * CELL_W, g.size * CELL_H * 1.15).setAlpha(g.a * up);
    }
    this.rest(this.lights, shown);
  }

  private drawEffects(now: number): void {
    const g = this.fx;
    if (this.effects.length > 0) this.effects = this.effects.filter((e) => now - e.t0 < e.dur);
    for (const e of this.effects) {
      const t = (now - e.t0) / e.dur;
      // Set for a moment yet to come.
      if (t < 0) continue;
      const x = wx(e.x), y = wy(e.y);
      switch (e.type) {
        case 'puff':
          // A breath of dust where one fell: faint, for the fallen figure itself is seen.
          g.fillStyle(e.color, 0.2 * (1 - t));
          g.fillCircle(x, y - e.r * 0.6, e.r * (0.6 + t * 0.5));
          g.lineStyle(1.5, 0xffffff, 0.4 * (1 - t));
          g.strokeCircle(x, y - e.r * 0.6, e.r * (0.6 + t * 0.9));
          break;
        case 'swing':
          g.fillStyle(0xfff6d8, 0.5 * (1 - t));
          g.slice(x, y - 14, e.r * (0.7 + 0.3 * t), e.angle - 1.05, e.angle + 1.05);
          g.fillPath();
          break;
        case 'burst':
          g.lineStyle(2.5, 0xfff0b8, 0.9 * (1 - t));
          g.strokeEllipse(x, y, e.r * 2 * (0.3 + 0.7 * t), e.r * 1.5 * (0.3 + 0.7 * t));
          break;
        case 'dust':
          for (let i = 0; i < 6; i += 1) {
            const a = (i / 6) * Math.PI * 2;
            g.fillStyle(0xb9ad9c, 0.6 * (1 - t));
            g.fillCircle(x + Math.cos(a) * e.w * (0.2 + t * 0.6), y + Math.sin(a) * e.w * 0.45 * (0.2 + t * 0.6) - t * 18, 9 + t * 10);
          }
          break;
        case 'slash': {
          // A short cut of an arc on the struck one, on the side the blow came from: it sweeps and is gone.
          const cx = wx(e.tx), cy = wy(e.ty) - 22;
          const from = Math.atan2(y - wy(e.ty), x - cx);
          const r = CELL_W * 0.3;
          const sweep = 0.8 * (0.6 + 0.4 * Math.min(1, t / 0.4));
          g.lineStyle(e.w * (1 - t * 0.5), e.color, 0.9 * (1 - t));
          g.beginPath();
          g.arc(cx + Math.cos(from) * r * 0.25, cy + Math.sin(from) * r * 0.25, r, from - 0.8, from - 0.8 + sweep * 2);
          g.strokePath();
          break;
        }
        case 'dash':
          g.lineStyle(14 * (1 - t), 0xffe9a8, 0.6 * (1 - t));
          g.lineBetween(x, y - 14, x + wx(e.dx), y - 14 + wy(e.dy));
          break;
        case 'fan': {
          // Seven arrows leave the bow together and fly to the edge of the cone; a pale wedge shows what it covers.
          const reach = Math.min(1, t * 1.6);
          g.fillStyle(0xfff0b8, 0.16 * (1 - t));
          g.beginPath();
          g.moveTo(x, y - 14);
          for (let i = 0; i <= 8; i += 1) {
            const a = e.angle - e.half + (e.half * 2 * i) / 8;
            g.lineTo(x + wx(Math.cos(a) * e.r * reach), y - 14 + wy(Math.sin(a) * e.r * reach));
          }
          g.closePath();
          g.fillPath();
          g.lineStyle(3, 0xfff6d8, 0.95 * (1 - t));
          for (let i = 0; i < 7; i += 1) {
            const a = e.angle - e.half + (e.half * 2 * i) / 6;
            const from = Math.max(0, reach - 0.28);
            g.lineBetween(
              x + wx(Math.cos(a) * e.r * from), y - 14 + wy(Math.sin(a) * e.r * from),
              x + wx(Math.cos(a) * e.r * reach), y - 14 + wy(Math.sin(a) * e.r * reach),
            );
          }
          break;
        }
        case 'chain': {
          // A lightning from hand to enemy to enemy: a streak between each two, changed a few times while it lasts, and a spark on each struck.
          const a = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
          const turn = Math.floor((now - e.t0) / CHAIN_FLICKER_MS);
          const spark = this.artSkin(SPARK_KEYS, false);
          for (let i = 1; i < e.pts.length; i += 1) {
            const from = e.pts[i - 1], to = e.pts[i];
            const x0 = wx(from.x), y0 = wy(from.y) - from.up, x1 = wx(to.x), y1 = wy(to.y) - to.up;
            const len = Math.hypot(x1 - x0, y1 - y0) || 1;
            const streak = this.artSkin(LIGHTNING_KEYS[(turn + i) % LIGHTNING_KEYS.length], false);
            if (streak) {
              // Anchored at its left middle, stretched to the other end, turned to it; no thinner than it was painted, no thicker than half as much again.
              const thick = Math.min(streak.h * 1.5, Math.max(streak.h, len * (streak.h / streak.w)));
              for (const add of [false, true]) {
                const img = this.stamp(streak.key).setOrigin(0, 0.5).setPosition(x0, y0).setDisplaySize(len, thick).setRotation(Math.atan2(y1 - y0, x1 - x0))
                  .setFlipY((turn + i) % 2 === 1).setDepth(DEPTH.fx + (add ? 1 : 0)).setAlpha(add ? a * 0.6 : a);
                if (add) img.setBlendMode(Phaser.BlendModes.ADD);
              }
            } else {
              // No picture of it: a broken line drawn here, new at every turn.
              const nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
              const pieces = Math.max(3, Math.round(len / 22));
              for (const [width, color, alpha] of [[5, 0x8fb8ff, 0.5], [2, 0xffffff, 1]] as const) {
                g.lineStyle(width, color, alpha * a);
                g.beginPath();
                g.moveTo(x0, y0);
                for (let j = 1; j < pieces; j += 1) {
                  const k = j / pieces;
                  const off = (((turn * 31 + i * 17 + j * 53) % 21) - 10) * 0.9;
                  g.lineTo(x0 + (x1 - x0) * k + nx * off, y0 + (y1 - y0) * k + ny * off);
                }
                g.lineTo(x1, y1);
                g.strokePath();
              }
            }
            if (spark) {
              const sw = 34 * (1 + 0.25 * ((turn + i) % 2));
              this.stamp(spark.key).setPosition(x1, y1).setDisplaySize(sw, sw * (spark.h / spark.w)).setRotation(((turn + i) % 4) * 1.57).setDepth(DEPTH.fx + 2).setAlpha(a).setBlendMode(Phaser.BlendModes.ADD);
            } else {
              g.fillStyle(0xffffff, 0.9 * a);
              g.fillCircle(x1, y1, 5);
            }
          }
          break;
        }
        case 'pic': {
          // Out quickly to its full size, then fading where it stands.
          const k = e.from + (1 - e.from) * Math.min(1, t / 0.35);
          const a = t < 0.35 ? 1 : 1 - (t - 0.35) / 0.65;
          this.stamp(e.key).setPosition(x, y - e.up - e.lift * t).setDisplaySize(e.w * k, e.h * k)
            .setDepth(e.flat ? y - 2 * CELL_H : DEPTH.fx).setAlpha(a);
          if (e.flat) this.stamp(e.key).setPosition(x, y - e.up).setDisplaySize(e.w * k, e.h * k).setDepth(DEPTH.shots).setAlpha(a * 0.45).setBlendMode(Phaser.BlendModes.ADD);
          break;
        }
        case 'rise':
          g.lineStyle(3, e.color, 0.95 * (1 - t));
          g.strokeEllipse(x, y, e.r * 2 * (1 - 0.5 * t), e.r * 1.4 * (1 - 0.5 * t));
          g.fillStyle(e.color, 0.35 * (1 - t));
          g.fillRect(x - e.r * 0.5 * (1 - t), y - e.r * 2.2 * t - 6, e.r * (1 - t), e.r * 2.2 * t + 6);
          break;
      }
    }

    if (this.floats.length > 0) this.floats = this.floats.filter((f) => {
      const t = (now - f.t0) / f.dur;
      if (t >= 1) {
        f.text.destroy();
        return false;
      }
      f.text.setPosition(wx(f.x), wy(f.y) - 30 - t * 34).setAlpha(t < 0.7 ? 1 : (1 - t) / 0.3);
      return true;
    });
  }

  /* ---------- what happened ---------- */

  onEvents(events: readonly GameEvent[]): void {
    if (!this.game || !this.lastState) return;
    const state = this.lastState;
    const now = viewNow();
    const centre = (spotId: string): Point | null => {
      const r = footprintOf(this.world, spotId);
      return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null;
    };
    const lunge = (unitId: number, to: Point | null | undefined): void => {
      const fig = this.units.get(unitId);
      if (!fig || !to) return;
      const dx = to.x - fig.x, dy = to.y - fig.y;
      const len = Math.hypot(dx, dy) || 1;
      fig.lungeUntil = now + LUNGE_MS;
      fig.lungeX = dx / len;
      fig.lungeY = dy / len;
      // The king too: he walks one way and strikes another, and looks at whom he strikes while the blow lasts.
      faceTo(fig.face, now, fig.x, to.x);
      // A blow that came without warning: its sheet is shown from the frame of the blow.
      if (fig.pace && fig.sheetFrom === null) fig.sheetFrom = now - startOnEvent(fig.pace);
    };

    let heals = 0;
    for (const e of events) {
      switch (e.type) {
        case 'unitStruck': {
          const target = this.units.get(e.targetIds[0]);
          lunge(e.unitId, target);
          const fig = this.units.get(e.unitId);
          const kings = e.unitId === KING_ID;
          if (fig) {
            this.fight(fig.x, fig.y, now);
            // Who strikes whom: a streak from the one to the other.
            for (const id of e.targetIds) {
              const hit = this.units.get(id);
              if (hit) this.effects.push({ type: 'slash', x: fig.x, y: fig.y, t0: now, dur: SLASH_MS, tx: hit.x, ty: hit.y, color: fig.side === 'enemy' ? ENEMY_SLASH : ALLY_SLASH, w: kings ? 3 : 2 });
            }
          }
          // Whoever is struck is thrown back from the one who struck, and back again; the king's blow throws further.
          if (fig) {
            for (const id of e.targetIds) {
              const hit = this.units.get(id);
              if (!hit || HEAVY.has(hit.kind)) continue;
              const dx = (hit.x - fig.x) * CELL_W, dy = (hit.y - fig.y) * CELL_H;
              const len = Math.hypot(dx, dy) || 1;
              const far = kings ? KING_RECOIL : RECOIL;
              hit.recoilAt = now;
              hit.recoilX = (dx / len) * far;
              hit.recoilY = (dy / len) * far;
            }
          }
          if (kings) {
            // The king's blow is seen: a brighter flash, and sparks where it lands.
            for (const id of e.targetIds) {
              const hit = this.units.get(id);
              if (!hit) continue;
              hit.flashUntil = now + FLASH_MS;
              hit.flashTint = KING_FLASH_TINT;
              this.air.spark(wx(hit.x), wy(hit.y) - hit.still.h * 0.45, 0xfff6c8, this.quality === 'full' ? 9 : 4);
            }
          }
          if (e.unitId === KING_ID && fig) {
            // The king's sword sweeps an arc.
            // Towards whom he struck — the way his picture looks — and not where he walks.
            const angle = target
              ? Math.atan2((target.y - fig.y) * CELL_H, (target.x - fig.x) * CELL_W)
              : Math.atan2(state.king.faceY * CELL_H, state.king.faceX * CELL_W);
            this.effects.push({ type: 'swing', x: fig.x, y: fig.y, t0: now, dur: 180, angle, r: 1.5 * CELL_W });
          }
          break;
        }
        case 'unitAttacked': {
          const striker = this.units.get(e.unitId);
          const wallOf = footprintOf(this.world, e.spotId);
          // It strikes the nearest side of the building, and looks at it.
          lunge(e.unitId, striker && wallOf ? nearestOn(wallOf, striker) : centre(e.spotId));
          if (striker && wallOf) {
            // The streak ends on the nearest side of what is struck.
            const tx = Math.min(wallOf.x + wallOf.w, Math.max(wallOf.x, striker.x));
            const ty = Math.min(wallOf.y + wallOf.h, Math.max(wallOf.y, striker.y));
            // Chips of stone and dust fly from where it is struck.
            this.air.spark(wx(tx), wy(ty) - 14, 0xcfc4b0, this.quality === 'full' ? 6 : 3);
            this.fight(striker.x, striker.y, now);
          }
          const b = this.buildings.get(e.spotId);
          if (b) b.shakeUntil = now + 160;
          // A ram's blow is felt through the ground.
          if (this.units.get(e.unitId)?.kind === 'ram') this.shake(3.2);
          this.alarms.set(e.spotId, now + ALARM_MS);
          break;
        }
        case 'unitShot': {
          const fig = this.units.get(e.unitId);
          // The one who shoots looks at whom he shoots.
          const aim = this.units.get(e.targetId);
          if (fig && aim) faceTo(fig.face, now, fig.x, aim.x);
          if (fig?.pace && fig.sheetFrom === null) fig.sheetFrom = now - startOnEvent(fig.pace);
          // A shot with a look of its own (a mage's fireball) is known from the moment it leaves the hand.
          if (e.look !== undefined) this.bolts.set(e.projectileId, e.look);
          break;
        }
        case 'unitHealed': {
          // The cleric makes his gesture: nothing in his state says so, the mending itself does.
          const healer = e.source.unitId !== undefined ? this.units.get(e.source.unitId) : undefined;
          const fig = this.units.get(e.unitId);
          if (healer) {
            if (fig) faceTo(healer.face, now, healer.x, fig.x);
            if (healer.pace && healer.sheetFrom === null) healer.sheetFrom = now - startOnEvent(healer.pace);
          }
          if (!fig) break;
          // One who is mended again while the light of the last mending still rises gets no second one.
          const fresh = now - fig.healedAt >= HEALED_MS * 0.6;
          fig.healedAt = now;
          if (!fresh || heals >= HEALS_A_STEP) break;
          heals += 1;
          const light = this.artSkin(FX_KEYS.heal, false);
          if (light) this.effects.push({ type: 'pic', x: fig.x, y: fig.y, t0: now, dur: 520, key: light.key, w: light.w * 1.5, h: light.h * 1.5, from: 0.7, lift: 16, up: 34, flat: false });
          else this.effects.push({ type: 'rise', x: fig.x, y: fig.y, t0: now, dur: 520, r: 16, color: 0xb8f5a0 });
          break;
        }
        case 'unitSheeped':
        case 'unitRestored': {
          // A clap of pale smoke where the one turns into the other.
          const fig = this.units.get(e.unitId);
          if (fig) this.effects.push({ type: 'puff', x: fig.x, y: fig.y, t0: now, dur: 420, color: 0xf4f0e4, r: 0.55 * CELL_W });
          break;
        }
        case 'unitHit': {
          const fig = this.units.get(e.unitId);
          if (!fig) break;
          // A flash of the king's blow, set a moment ago, is not cut short.
          if (now + FLASH_MS > fig.flashUntil || fig.flashTint !== KING_FLASH_TINT) {
            fig.flashUntil = now + FLASH_MS;
            fig.flashTint = FLASH_TINT;
          }
          this.air.spark(wx(fig.x), wy(fig.y) - fig.still.h * 0.45 - fig.fly, fig.side === 'enemy' ? 0xfff0b0 : 0xffb9a0, this.quality === 'full' ? 4 : 2);
          // Hurt by a modifier (the stakes of a wall): a small ring at its feet says the blow came from no one's hand.
          if (e.source.modId !== undefined) {
            this.effects.push({ type: 'burst', x: fig.x, y: fig.y, t0: now, dur: 260, r: 16 });
            // «Колья»: two pale spikes drive up through it.
            if (e.source.modId === 'stakes') {
              for (const dx of [-0.16, 0.14]) this.effects.push({ type: 'slash', x: fig.x + dx, y: fig.y + 0.1, t0: now, dur: 240, tx: fig.x + dx * 1.6, ty: fig.y - 0.75, color: 0xf3e3c0, w: 4 });
            }
          }
          break;
        }
        case 'unitLeft': {
          // It has had its time and flies away: its figure, let go on this frame, rises and is gone.
          const gone = this.fading.find((f) => f.id === e.unitId && !f.corpse);
          if (gone) {
            gone.left = true;
            gone.t0 = now;
            gone.side = gone.img.flipX ? -1 : 1;
          }
          break;
        }
        case 'unitChained': {
          const fig = this.units.get(e.unitId);
          // One the lightning killed has let its figure go on this very frame: it is struck where it stood.
          const hit = e.hitIds.map((id) => {
            const f = this.units.get(id);
            if (f) return { x: f.x, y: f.y, up: f.still.h * f.still.ay * 0.45 + f.fly };
            const gone = this.fading.find((x) => x.id === id);
            return gone ? { x: gone.x / CELL_W, y: gone.y / CELL_H, up: 22 } : null;
          }).filter((pt): pt is { x: number; y: number; up: number } => pt !== null);
          if (!fig || hit.length === 0) break;
          faceTo(fig.face, now, fig.x, hit[0].x);
          if (fig.pace && fig.sheetFrom === null) fig.sheetFrom = now - startOnEvent(fig.pace);
          // From the mage's raised hand to the first, and from each struck to the next: at the height of a chest, or of one that flies.
          const pts = [{ x: fig.x, y: fig.y, up: fig.still.h * fig.still.ay * 0.8 }, ...hit];
          this.effects.push({ type: 'chain', x: fig.x, y: fig.y, t0: now, dur: CHAIN_MS, pts });
          break;
        }
        case 'unitDied': {
          // Its figure, let go on this frame, falls and lies instead of fading.
          const gone = this.fading.find((f) => f.id === e.unitId && !f.corpse && !f.left);
          if (gone) {
            gone.corpse = true;
            gone.t0 = now;
            // Where many have fallen in one place the oldest go early: a heap is not left.
            const lie = this.quality === 'full' ? LIE_MS : LIE_REDUCED_MS;
            const near = this.fading.filter((f) => f.corpse && f !== gone && now - f.t0 < FALL_MS + lie && Math.abs(f.x - gone.x) < CELL_W && Math.abs(f.y - gone.y) < CELL_H);
            for (let i = 0; i < near.length + 1 - FALLEN_NEAR; i += 1) near[i].t0 = now - FALL_MS - lie;
          }
          const look = unitLook(e.kind, e.unitId > 0 ? 'enemy' : 'ally');
          this.effects.push({ type: 'puff', x: e.x, y: e.y, t0: now, dur: 380, color: hexOf(look.fill), r: look.radius * CELL_W * 0.8 });
          break;
        }
        case 'projectileLanded': {
          if (this.fireShots.delete(e.projectileId)) this.fireBursts.push({ x: e.x, y: e.y, t0: now });
          const look = this.bolts.get(e.projectileId);
          this.bolts.delete(e.projectileId);
          const flash = look === 'fireball' ? this.artSkin(FX_KEYS.burst, false) : null;
          // A fireball hurts the one it hits and nobody beside: it bursts on him, at the height it struck, no wider than a man.
          const struck = e.hitIds.length > 0 ? this.units.get(e.hitIds[0]) : undefined;
          const up = struck ? struck.still.h * struck.still.ay * 0.4 + struck.fly : 14;
          if (flash) this.effects.push({ type: 'pic', x: e.x, y: e.y, t0: now, dur: 380, key: flash.key, w: CELL_W * 1.25, h: CELL_W * 1.25 * (flash.h / flash.w), from: 0.45, lift: 6, up, flat: false });
          else if (look === 'fireball') this.effects.push({ type: 'rise', x: e.x, y: e.y, t0: now, dur: 300, r: 20, color: 0xffa64a });
          else this.effects.push({ type: 'burst', x: e.x, y: e.y, t0: now, dur: 220, r: e.hitIds.length > 1 ? 60 : 14 });
          break;
        }
        case 'buildingDestroyed': {
          const c = centre(e.spotId);
          const r = footprintOf(this.world, e.spotId);
          if (c && r) {
            this.effects.push({ type: 'dust', x: c.x, y: c.y, t0: now, dur: 900, w: wx(Math.max(r.w, r.h)) });
            this.air.burst(wx(c.x), wy(c.y), wx(r.w));
          }
          this.shake(4);
          break;
        }
        case 'abilityUsed': {
          const fig = this.units.get(e.unitId);
          const king = this.world.content.king;
          const ability = e.ability === 'volley' && king ? kingAbility(state, this.world, king) : null;
          if (fig && ability?.kind === 'volley') {
            // The volley is loosed from the bow: the sheet of the shot.
            if (fig.pace) fig.sheetFrom = now - startOnEvent(fig.pace);
            this.effects.push({
              type: 'fan', x: fig.x, y: fig.y, t0: now, dur: 420,
              angle: Math.atan2(e.dirY, e.dirX), half: (ability.arcDeg / 2) * (Math.PI / 180), r: ability.range,
            });
          } else if (fig) this.effects.push({ type: 'dash', x: fig.x, y: fig.y, t0: now, dur: 320, dx: e.dirX * 4, dy: e.dirY * 4 });
          if (e.unitId === KING_ID) {
            this.rushUntil = now + 380;
            this.shake(2.6);
          }
          break;
        }
        case 'income': {
          // A modifier may take gold in the morning: that floats up as a minus.
          const c = centre(e.spotId);
          if (c && e.amount !== 0) this.float(e.amount > 0 ? `+${e.amount}` : `−${-e.amount}`, c.x, c.y - (e.modId ? 0.6 : 0), now);
          break;
        }
        case 'squadOrdered':
          this.effects.push({ type: 'burst', x: e.x, y: e.y, t0: now, dur: 420, r: 34 });
          break;
        case 'unitLeapt': {
          // In the battle the leaper never leaves its place: the bound to the enemy and back is drawn here.
          const fig = this.units.get(e.unitId);
          if (fig) {
            fig.leapAt = now;
            fig.leapX = e.x;
            fig.leapY = e.y;
            fig.face.heldUntil = now + LEAP_MS;
            fig.face.left = e.x < fig.x;
            fig.left = fig.face.left;
            // The blow lands when he is there: a streak across the enemy, and its flash.
            this.effects.push({ type: 'slash', x: e.x - 0.25, y: e.y - 0.2, t0: now + LEAP_MS * 0.3, dur: 200, tx: e.x + 0.25, ty: e.y - 0.5, color: 0xd9c8ff, w: 5 });
          }
          break;
        }
        case 'soldierReturned':
          // A soldier of the reserve steps back into his place: a light rises where he stands.
          this.effects.push({ type: 'rise', x: e.x, y: e.y, t0: now, dur: 900, r: 20, color: 0x9fe8ff });
          break;
        case 'modTriggered':
          if (e.x !== undefined && e.y !== undefined) {
            // The first time a perk does its work in a night is a moment; one that works again and again is marked small.
            const first = !this.firedTonight.has(e.modId);
            this.firedTonight.add(e.modId);
            this.effects.push({ type: 'rise', x: e.x, y: e.y, t0: now, dur: first ? 1400 : 500, r: first ? 90 : 18, color: 0xffe07a });
            if (first) {
              this.effects.push({ type: 'burst', x: e.x, y: e.y, t0: now, dur: 900, r: 150 });
              this.shake(3);
            }
          }
          break;
        case 'nightStarted':
          // A night lost or left tells of no end: the first work of each perk is a moment again.
          this.firedTonight.clear();
          break;
        case 'nightEnded':
          this.firedTonight.clear();
          this.alarms.clear();
          this.fights = [];
          break;
        case 'built':
        case 'upgraded':
        case 'repaired': {
          const c = centre(e.spotId);
          if (c) this.effects.push({ type: 'burst', x: c.x, y: c.y, t0: now, dur: 360, r: 70 });
          const b = this.buildings.get(e.spotId);
          if (b && e.type !== 'repaired') b.popAt = now;
          break;
        }
        default:
          break;
      }
    }
    // A long fast-forward must not leave a pile of flashes behind.
    if (this.effects.length > 120) this.effects.splice(0, this.effects.length - 120);
  }

  /** What a unit that stands and strikes is striking, as the battle's state has it: a unit, or the nearest point of a building. */
  private targetOf(state: GameState, u: GameState['units'][number]): FacePoint | null {
    const unitId = u.enemy?.targetUnit ?? u.soldier?.targetUnit ?? null;
    if (unitId !== null) {
      const fig = this.units.get(unitId);
      if (fig) return fig;
      const other = state.units.find((x) => x.id === unitId);
      return other ?? null;
    }
    const spotId = u.enemy?.targetSpot ?? null;
    const r = spotId !== null ? footprintOf(this.world, spotId) : undefined;
    return r ? nearestOn(r, u) : null;
  }

  /** A blow fell here: the fight it belongs to goes on, or a new one is begun. */
  private fight(x: number, y: number, now: number): void {
    for (const f of this.fights) {
      if (Math.abs(f.x - x) < FIGHT_CELLS && Math.abs(f.y - y) < FIGHT_CELLS) {
        f.until = now + FIGHT_MS;
        // It drifts with the blows.
        f.x += (x - f.x) * 0.2;
        f.y += (y - f.y) * 0.2;
        return;
      }
    }
    if (this.fights.length >= FIGHTS_MAX) this.fights.shift();
    this.fights.push({ x, y, until: now + FIGHT_MS });
  }

  /** Two crossed swords in a dark round, with a notch towards where the fight is: a fight out of sight. */
  private swords(sx: number, sy: number, angle: number, size: number, alpha: number): void {
    const k = 1 / this.rig.cam.scale;
    const p = this.atScreen(sx, sy);
    const g = this.marks;
    const r = size * 0.5 * k;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    g.fillStyle(0xf2d27a, alpha);
    g.fillTriangle(p.x + cos * (r + 9 * k), p.y + sin * (r + 9 * k), p.x + cos * r * 0.8 - sin * r * 0.5, p.y + sin * r * 0.8 + cos * r * 0.5, p.x + cos * r * 0.8 + sin * r * 0.5, p.y + sin * r * 0.8 - cos * r * 0.5);
    g.fillStyle(0x20140e, 0.9 * alpha);
    g.fillCircle(p.x, p.y, r);
    g.lineStyle(2.5 * k, 0xf2d27a, alpha);
    g.strokeCircle(p.x, p.y, r);
    const b = r * 0.62;
    for (const d of [-1, 1]) {
      // The blade, from the lower corner to the upper one, and its guard across near the hilt.
      g.lineStyle(3.2 * k, 0xf4f1e6, alpha);
      g.lineBetween(p.x - d * b, p.y + b, p.x + d * b, p.y - b);
      g.lineStyle(2.6 * k, 0xd9a441, alpha);
      g.lineBetween(p.x - d * b * 0.72 - b * 0.3, p.y + b * 0.42 - d * b * 0.3, p.x - d * b * 0.28 + b * 0.02, p.y + b * 0.72 + d * b * 0.02);
    }
  }

  private float(label: string, x: number, y: number, now: number): void {
    const text = this.scene.add.text(wx(x), wy(y), label, {
      fontFamily: '"Trebuchet MS", "Segoe UI", "DejaVu Sans", Arial, sans-serif',
      fontStyle: 'bold',
      fontSize: '22px',
      color: '#ffe07a',
      stroke: '#3a2a1c',
      strokeThickness: 5,
    }).setOrigin(0.5, 1).setDepth(DEPTH.text).setResolution(Math.max(2, this.figureRes));
    this.floats.push({ text, x, y, t0: now, dur: 1500 });
    if (this.floats.length > 40) this.floats.shift()?.text.destroy();
  }

  private shake(amp: number): void {
    this.shakeUntil = viewNow() + 220;
    this.shakeAmp = amp;
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
  }

  /** How many things the scene holds now: for a check that a long battle leaves nothing behind. */
  census(): Record<string, number> {
    return {
      objects: this.scene.children?.length ?? 0,
      tweens: this.scene.tweens?.getTweens().length ?? 0,
      textures: this.scene.textures ? Object.keys(this.scene.textures.list).length : 0,
      units: this.units.size,
      buildings: this.buildings.size,
      fading: this.fading.length,
      effects: this.effects.length,
      floats: this.floats.length,
      stamps: this.stamps.length,
      labels: this.labels.length,
      shadows: this.shadows.length,
      rings: this.rings.length,
      nightFigs: this.nightFigs.length,
    };
  }

  setSelection(squads: readonly string[]): void {
    this.selection = [...squads];
  }

  setSurge(surge: SurgeMark | null): void {
    this.surge = surge;
  }

  setGates(gates: readonly { gateId: string; tint: number }[]): void {
    this.gateTints.clear();
    for (const g of gates) this.gateTints.set(g.gateId, g.tint);
  }

  pulseGate(gateId: string): void {
    this.pulsed = { gateId, t0: viewNow() };
  }

  private tintOf(gateId: string): number {
    return this.gateTints.get(gateId) ?? 0xe2533a;
  }

  /**
   * A gate's plate: at the gate when it is in sight, at the edge of the screen towards it when not;
   * or, given `towards`, at the edge of the screen towards that point. An arrow in the gate's colour,
   * the enemies as small pictures with their numbers, and — for a surge still to come — in how many
   * seconds. The same size whatever the zoom. Laid out here, drawn by `drawPlates`.
   */
  /** Whether a gate is on the screen at all. */
  private gateSeen(world: World, gateId: string, box: EdgeBox): boolean {
    const lane = world.lanes.get(gateId);
    if (!lane) return false;
    const at = this.screenOf(lane.def.points[0].x, lane.def.points[0].y);
    const view = this.rig.viewport;
    return at.x >= -8 && at.x <= view.w + 8 && at.y >= box.top - 40 && at.y <= view.h + 8;
  }

  /** A point far out beyond a gate in sight, along its road outwards: the edge of the screen towards it is the gate's own side. */
  private gateOutwards(a: Point, b: Point, at: Point, box: EdgeBox): Point {
    const dx = (a.x - b.x) * CELL_W, dy = (a.y - b.y) * CELL_H;
    const len = Math.hypot(dx, dy) || 1;
    const far = (box.right - box.left) + (box.bottom - box.top);
    return { x: at.x + (dx / len) * far, y: at.y + (dy / len) * far };
  }

  /** The castle on the screen, with a little air round it; null when it is out of sight. */
  private castleBox(): { x0: number; y0: number; x1: number; y1: number } | null {
    const f = footprintOf(this.world, CASTLE_SPOT);
    if (!f) return null;
    const a = this.screenOf(f.x, f.y), b = this.screenOf(f.x + f.w, f.y + f.h);
    const cell = this.rig.cellSize();
    const vp = this.rig.viewport;
    // The picture of the castle stands taller than its ground.
    const box = { x0: a.x - cell.w * 0.3, y0: a.y - cell.h * 1.6, x1: b.x + cell.w * 0.3, y1: b.y + cell.h * 0.3 };
    return box.x1 < 0 || box.x0 > vp.w || box.y1 < 0 || box.y0 > vp.h ? null : box;
  }

  private plate(world: World, gateId: string, enemies: readonly { enemy: string; count: number }[], sec: number | null, box: EdgeBox, small: boolean, now: number, towards: Point | null, young: boolean): void {
    const lane = world.lanes.get(gateId);
    if (!lane) return;
    const tint = this.tintOf(gateId);
    const [a, b] = lane.def.points;
    const along = Math.atan2((b.y - a.y) * CELL_H, (b.x - a.x) * CELL_W);
    const at = towards ?? this.screenOf(a.x, a.y);
    // A gate counts as in sight when it is on the screen at all, though it lies at the very edge of it.
    const view = this.rig.viewport;
    const seen = !towards && at.x >= -8 && at.x <= view.w + 8 && at.y >= box.top - 40 && at.y <= view.h + 8;
    // On a phone the field is small and a plate beside a gate lies on the fight or on the castle: there a
    // plate always stands at the edge of the screen on the side its enemies come from.
    const e = seen && !small ? null : toEdge(seen ? this.gateOutwards(a, b, at, box) : at, box);
    const pulsed = this.pulsed && this.pulsed.gateId === gateId && now - this.pulsed.t0 < PULSE_MS ? 0.5 + 0.5 * Math.sin((now - this.pulsed.t0) / 70) : 0;
    const beat = Math.max(pulsed, young ? 0.5 + 0.5 * Math.sin(now / 130) : 0);
    const near = sec !== null && sec <= 5;
    // What stands on the plate: at most two kinds on a phone, three at a desk; the rest as a number.
    const most = small ? 2 : 3;
    const shown = enemies.slice(0, most);
    const rest = enemies.slice(most).reduce((n, x) => n + x.count, 0);
    const pic = small ? 20 : 26, gap = small ? 3 : 4;
    const words: string[] = shown.map((x) => `×${x.count}`);
    const tail = `${rest > 0 ? `+${rest}` : ''}${rest > 0 && sec !== null ? ' ' : ''}${sec !== null ? this.secWord(sec) : ''}`;
    const arrowW = small ? 16 : 20;
    // Each kind has a cell of its own, as wide as its picture and its number really are; what is left
    // over and the seconds stand apart from them, behind a line.
    const scale = small ? 0.8 : 0.72;
    const wordW = words.map((t) => this.textWidth(t, scale));
    const tailW = tail ? this.textWidth(tail, scale) : 0;
    const sep = tail ? gap * 3 : 0;
    let w = gap * 2 + arrowW;
    for (const tw of wordW) w += pic + gap + tw + gap * 2;
    if (tail) w += sep + tailW + gap * 2;
    const h = pic + gap * 2;
    // The anchor: the arrow's place. The plate runs inwards from it, and is kept on the screen.
    const cell = this.rig.cellSize();
    // A gate in sight: the plate stands beside the road, beyond the gate's banner, clear of the lane —
    // those who come through the gate and those who fight there are not under it.
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    const aside = Math.abs(nx) * (w / 2 + cell.w * 1.1) + Math.abs(ny) * (h / 2 + cell.h * 1.25);
    const ax = e ? e.x : at.x + ((b.x - a.x) / len) * cell.w * 0.9 + Math.sign(nx) * (Math.abs(nx) > 0.5 ? aside : 0);
    const ay = e ? e.y : at.y + ((b.y - a.y) / len) * cell.h * 0.9 + Math.sign(ny) * (Math.abs(ny) > 0.5 ? aside : 0);
    const angle = e ? e.angle : along + Math.PI;
    const leftward = Math.cos(angle) > 0.3;
    const vp = this.rig.viewport;
    let x0 = !e ? ax - w / 2 : leftward ? ax - w + arrowW / 2 : Math.abs(Math.cos(angle)) <= 0.3 ? ax - w / 2 : ax - arrowW / 2;
    x0 = Math.max(4, Math.min(vp.w - w - 4, x0));
    let y0 = Math.max(insetsFor(vp).top + 4, Math.min(vp.h - h - 4, ay - h / 2));
    if (small) {
      // Never on the castle: moved along its edge of the screen to the nearer side of it.
      const c = this.castleBox();
      if (c && x0 < c.x1 && x0 + w > c.x0 && y0 < c.y1 && y0 + h > c.y0) {
        if (Math.abs(Math.sin(angle)) > Math.abs(Math.cos(angle))) x0 = x0 + w / 2 < (c.x0 + c.x1) / 2 ? Math.max(4, c.x0 - w - 4) : Math.min(vp.w - w - 4, c.x1 + 4);
        else y0 = y0 + h / 2 < (c.y0 + c.y1) / 2 ? Math.max(insetsFor(vp).top + 4, c.y0 - h - 4) : Math.min(vp.h - h - 4, c.y1 + 4);
      }
    }
    this.plateList.push({ id: `${gateId}${towards ? '.far' : ''}`, x0, y0, w, h, tint, angle, leftward, shown, words, wordW, tail, tailW, near, beat, young, small, faded: false, edge: e !== null });
  }

  /** Draws the plates of this frame, each moved clear of those laid before it. */
  private drawPlates(): void {
    const vp = this.rig.viewport;
    const top = insetsFor(vp).top + 4;
    stackPlates(this.plateList, top, vp.h - 4);
    const g = this.marks;
    const k = 1 / this.rig.cam.scale;
    // A plate that would lie on a figure lets it show through: the fight is never hidden by a plate.
    const cell = this.rig.cellSize();
    const units = this.lastState?.units ?? [];
    const feet: Point[] = [];
    for (const u of units) if (u.hp > 0) feet.push(this.screenOf(u.x, u.y));
    const covers = (pl: PlateBox, y0: number): boolean => {
      for (const p of feet) if (p.x + cell.w * 0.45 > pl.x0 && p.x - cell.w * 0.45 < pl.x0 + pl.w && p.y + 4 > y0 && p.y - cell.h * 1.2 < y0 + pl.h) return true;
      return false;
    };
    // A plate that would lie on a figure steps aside along its edge to the nearest free place, gliding
    // there and back; with no free place near, it lets the figures show through.
    const live = new Set<string>();
    for (let i = 0; i < this.plateList.length; i += 1) {
      const pl = this.plateList[i];
      live.add(pl.id);
      let want = 0;
      // On a phone a plate of the top or of the bottom edge stays at its edge: it lets the figures show through.
      const pinned = pl.small && pl.edge && Math.abs(Math.sin(pl.angle)) > Math.abs(Math.cos(pl.angle));
      if (!pinned && covers(pl, pl.y0)) {
        const step = pl.h + 6;
        const others = this.plateList.filter((o) => o !== pl);
        const free = (dy: number): boolean => {
          const y = pl.y0 + dy;
          if (y < top || y + pl.h > vp.h - 4 || covers(pl, y)) return false;
          return !others.some((o) => pl.x0 < o.x0 + o.w + 4 && o.x0 < pl.x0 + pl.w + 4 && y < o.y0 + o.h + 4 && o.y0 < y + pl.h + 4);
        };
        // The place it had on the last frame is kept while it is still free: a plate does not hop about.
        const had = this.plateShift.get(pl.id)?.want ?? 0;
        if (had !== 0 && free(had)) want = had;
        else for (const n of [1, -1, 2, -2, 3, -3]) if (free(n * step)) { want = n * step; break; }
      }
      const shift = this.plateShift.get(pl.id) ?? { want: 0, at: 0 };
      shift.want = want;
      shift.at += (want - shift.at) * 0.22;
      if (Math.abs(want - shift.at) < 0.5) shift.at = want;
      this.plateShift.set(pl.id, shift);
      pl.y0 += shift.at;
      pl.faded = covers(pl, pl.y0);
    }
    for (const id of this.plateShift.keys()) if (!live.has(id)) this.plateShift.delete(id);
    for (const pl of this.plateList) {
      const { x0, y0, w, h, tint, small } = pl;
      const see = pl.faded ? PLATE_FADED : 1;
      const pic = small ? 20 : 26, gap = small ? 3 : 4, arrowW = small ? 16 : 20;
      const p0 = this.atScreen(x0, y0);
      const grow = 1 + pl.beat * (pl.young ? 0.16 : 0.12);
      const gx = p0.x - (w * (grow - 1) * k) / 2, gy = p0.y - (h * (grow - 1) * k) / 2;
      if (pl.young) {
        // The first surge of the night: a glow in the gate's colour beats round the plate.
        g.lineStyle((6 + pl.beat * 6) * k, tint, (0.18 + 0.3 * pl.beat) * see);
        g.strokeRoundedRect(gx - 3 * k, gy - 3 * k, w * k * grow + 6 * k, h * k * grow + 6 * k, 10 * k);
      }
      g.fillStyle(0x1c120c, 0.88 * see);
      g.fillRoundedRect(gx, gy, w * k * grow, h * k * grow, 7 * k);
      g.lineStyle((pl.near || pl.beat > 0 ? 3.5 : 2.5) * k, pl.beat > 0.5 ? 0xffffff : tint, see);
      g.strokeRoundedRect(gx, gy, w * k * grow, h * k * grow, 7 * k);
      // The arrow points to the gate: at the end of the plate nearest to it.
      const cx = pl.leftward ? x0 + w - gap - arrowW / 2 : x0 + gap + arrowW / 2;
      const cy = y0 + h / 2;
      this.arrow(cx, cy, pl.angle, arrowW, tint, see);
      let x = pl.leftward ? x0 + gap : x0 + gap * 2 + arrowW;
      for (let i = 0; i < pl.shown.length; i += 1) {
        const skin = this.unitSkins(pl.shown[i].enemy, 'enemy').still;
        const img = this.stamp(skin.key, skin.strip ? 0 : undefined);
        const c = this.atScreen(x + pic / 2, cy);
        const fit = (pic / Math.max(skin.w, skin.h)) * k;
        img.setPosition(c.x, c.y).setScale(skin.scale * fit).setDepth(DEPTH.marks + 1).setAlpha(see);
        x += pic + gap;
        const tw = pl.wordW[i];
        this.label(pl.words[i], x + tw / 2, cy, '#fff3d6', small ? 0.8 : 0.72, see);
        x += tw + gap * 2;
      }
      if (pl.tail) {
        // A thin line parts the seconds from the numbers of the enemies: «×7» and «5 с» are never read as one.
        const sep = gap * 3;
        const l = this.atScreen(x + sep / 2 - gap, y0 + gap * 1.5);
        g.lineStyle(1.5 * k, 0xfff3d6, 0.35 * see);
        g.lineBetween(l.x, l.y, l.x, l.y + (h - gap * 3) * k);
        x += sep;
        this.label(pl.tail, x + pl.tailW / 2, cy, pl.near ? '#ff9a80' : '#ffe7a8', small ? 0.8 : 0.72, see);
      }
    }
  }

  /** The plates of the last frame, in screen points: for the checks. */
  get platesShown(): readonly { x0: number; y0: number; w: number; h: number; young: boolean; tail: string; faded: boolean }[] {
    return this.plateList;
  }

  /** How far each plate has stepped aside from the figures, by plate: where it wants to be and where it is on its way there. */
  private readonly plateShift = new Map<string, { want: number; at: number }>();
  private measurer: CanvasRenderingContext2D | null = null;
  private readonly textWidths = new Map<string, number>();

  /** The width of a label's text on the screen, in points: measured in the label's own letters, not guessed from their number. */
  private textWidth(text: string, scale: number): number {
    let w = this.textWidths.get(text);
    if (w === undefined) {
      this.measurer ??= document.createElement('canvas').getContext('2d');
      if (this.measurer) {
        this.measurer.font = 'bold 32px "Trebuchet MS", "Segoe UI", "DejaVu Sans", Arial, sans-serif';
        w = this.measurer.measureText(text).width + 8;
      } else w = text.length * 20 + 8;
      this.textWidths.set(text, w);
    }
    return w * (this.rig.viewport.h <= 500 ? 0.5 : 0.7) * scale;
  }

  /** A banner in the gate's colour standing at each gate, by day and by night. */
  private drawBanners(world: World, now: number): void {
    const g = this.marks;
    const k = Math.max(1, this.farUp);
    for (const gate of world.land.gates) {
      const lane = world.lanes.get(gate.id);
      if (!lane) continue;
      const [a, b] = lane.def.points;
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      // Beside the road, a little way in from the gate.
      const x = wx(a.x + ((b.x - a.x) / len) * 0.9 - ((b.y - a.y) / len) * 0.85);
      const y = wy(a.y + ((b.y - a.y) / len) * 0.9 + ((b.x - a.x) / len) * 0.85);
      const beat = this.pulsed && this.pulsed.gateId === gate.id && now - this.pulsed.t0 < PULSE_MS ? 1 + 0.35 * Math.abs(Math.sin((now - this.pulsed.t0) / 90)) : 1;
      const s = k * beat;
      const wave = Math.sin(now / 420 + gate.x) * 3 * s;
      g.lineStyle(3 * s, 0x2a1c12, 1);
      g.lineBetween(x, y, x, y - 46 * s);
      g.fillStyle(0x1c120c, 0.9);
      g.fillTriangle(x - 1, y - 48 * s, x + 30 * s, y - 39 * s + wave, x - 1, y - 24 * s);
      g.fillStyle(this.tintOf(gate.id), 1);
      g.fillTriangle(x + 1, y - 45 * s, x + 26 * s, y - 38 * s + wave, x + 1, y - 27 * s);
      g.fillStyle(0xf2d27a, 1);
      g.fillCircle(x, y - 47 * s, 3 * s);
    }
  }

  /** The names of what may stand on the empty spots, by kind; `always`: shown by day at any zoom (a touch screen has no hover). */
  setSpotNames(names: Readonly<Record<string, string>> | null, always = false): void {
    this.spotNames = names ? { names, always } : null;
  }

  setHover(spotId: string | null): void {
    this.hover = spotId;
  }

  setHoverSquad(spotId: string | null): void {
    this.hoverSquad = spotId;
  }

  setTarShown(on: boolean): void {
    this.tarOn = on;
    if (!on) this.tar.reset();
  }

  get tarShown(): { globs: number; puddles: number; splashes: number; prints: number; flames: number; dark: number; glows: number; thrown: number; landed: number; towers: { spotId: string; active: boolean; tarred: number; burning: number; fire: boolean }[]; art: boolean; fiery: number; alight: number; caught: number; runs: number; ran: number; fireStones: number; fireTowers: number; cold: boolean } {
    const t = this.tar;
    return {
      globs: t.globs.length, puddles: t.puddles.length, splashes: t.splashes.length, prints: t.drips.length, flames: this.tarFlames,
      dark: [...t.tarred].filter((id) => this.units.get(id)?.tint === TARRED).length, glows: this.tarGlows, thrown: t.thrown, landed: t.landed,
      towers: t.towers.map((w) => ({ spotId: w.spotId, active: w.active, tarred: w.tarred.length, burning: w.burning.length, fire: w.fire })),
      art: this.artSkin(['fx.tar.glob'], false) !== null,
      fiery: this.tarFiery, alight: t.ignited.size, caught: t.caught, runs: t.runs.length, ran: t.ran, fireStones: this.fireStones, fireTowers: this.fireTowers, cold: this.artSkin(['fx.tar.glob.cold'], false) !== null,
    };
  }

  /** A picture of the tar: the art's own under `fx.tar.<name>` where it has one, else one drawn here. */
  /** A picture of tar that does not burn: the art's cold one where it has it, else the burning one, to be darkened (`TAR_COLD`). */
  private coldSkin(name: 'glob' | 'splash' | 'puddle' | 'puddle.2'): { skin: Skin; own: boolean } {
    const own = this.artSkin(name === 'puddle.2' ? ['fx.tar.puddle.cold.2', 'fx.tar.puddle.cold'] : [`fx.tar.${name}.cold`], false);
    return own ? { skin: own, own: true } : { skin: this.tarSkin(name), own: false };
  }

  /** A picture of the catapult's fire (`fx.<name>`), or null where the art has none: what is drawn here then stands in for it. */
  private fireSkin(name: 'firestone' | 'firestone.burst' | 'ignite' | 'burn.body'): Skin | null {
    return this.artSkin([`fx.${name}`], false);
  }

  private tarSkin(name: 'glob' | 'splash' | 'puddle' | 'puddle.2' | 'flame'): Skin {
    const own = this.artSkin(name === 'puddle.2' ? ['fx.tar.puddle.2', 'fx.tar.puddle'] : [`fx.tar.${name}`], false);
    if (own) return own;
    switch (name) {
      case 'glob': return this.standIn('ph.fx.tar.glob', () => ({ w: 22, h: 22, anchorX: 0.5, anchorY: 0.5 }), (ctx) => paintTarGlob(ctx, 22));
      case 'splash': return this.standIn('ph.fx.tar.splash', () => ({ w: 64, h: 64, anchorX: 0.5, anchorY: 0.6 }), (ctx) => paintTarSplash(ctx, 64));
      case 'flame': return this.standIn('ph.fx.tar.flame', () => ({ w: 16, h: 24, anchorX: 0.5, anchorY: 1 }), (ctx) => paintTarFlame(ctx, 16, 24));
      default: return this.standIn('ph.fx.tar.puddle', () => ({ w: 60, h: 26, anchorX: 0.5, anchorY: 0.5 }), (ctx) => paintTarPuddle(ctx, 60, 26));
    }
  }

  /** A catapult whose stones are of fire wears its fire: the art's overlay, exactly over the tower, breathing. By day and by night. */
  private drawFireTowers(state: GameState, now: number): void {
    this.fireTowers = 0;
    for (const b of Object.values(state.buildings)) {
      const ignite = isStanding(b) ? shotOf(this.world, b)?.ignite : undefined;
      if (!ignite || !(ignite.dps[b.level - 1] > 0)) continue;
      const fig = this.buildings.get(b.spotId);
      const body = fig?.imgs.length === 1 ? fig.imgs[0] : null;
      // While the engine throws, its fire is the sheet's own, frame for frame.
      const at = this.enginesNow.find((e) => e.spotId === b.spotId);
      const thrown = at && body ? this.shotSheet(b, '.fire') : null;
      const fire = thrown ?? (body ? this.artSkin([`building.${b.variantId}.${b.level}.fire`], false) : null);
      if (!body || !fire) continue;
      const beat = 0.8 + 0.2 * Math.sin(now / 230 + body.x * 0.01);
      this.stamp(fire.key, thrown && at ? at.frame : undefined).setOrigin(body.originX, body.originY).setPosition(body.x, body.y).setScale(body.scaleX, body.scaleY)
        .setDepth(state.phase === 'night' ? DEPTH.night + 2 + body.y * 0.01 : body.depth + 0.01).setAlpha(beat);
      this.fireTowers += 1;
    }
  }

  /** A picture of the tar for this frame, over the night: placed by its own anchor, at `size` of its size on the field. */
  private tarStamp(skin: Skin, x: number, y: number, size: number, depth: number, frame?: number): Phaser.GameObjects.Image {
    return this.stamp(skin.key, skin.strip ? frame ?? 0 : undefined).setOrigin(skin.ax, skin.ay).setPosition(x, y).setScale(skin.scale * size).setDepth(depth);
  }

  /**
   * The tar tower at work (`tar.ts`): the cauldron aglow, the globs in the air, the bursts, the puddles,
   * the tar at the feet of those it holds and their footprints, a small flame on those alight. All of
   * it is drawn over the night — under it a puddle is a dark stain with its fire out. The reduced
   * picture keeps the glob, its burst and the dark of the tarred; all else is the full one's.
   */
  private drawTar(state: GameState, now: number): void {
    const t = this.tar;
    this.tarFlames = 0;
    this.tarGlows = 0;
    this.tarFiery = 0;
    this.drawFireTowers(state, now);
    if (t.towers.length === 0 && t.globs.length === 0 && t.puddles.length === 0 && t.splashes.length === 0 && t.drips.length === 0 && t.tarred.size === 0 && t.runs.length === 0 && this.fireBursts.length === 0) return;
    const full = this.quality === 'full';
    // What lies on the ground is over the night and under the figures drawn over it; what burns at the feet stands among them.
    const GROUND = DEPTH.night + 1, AIR = DEPTH.night + 60;
    const among = (y: number): number => DEPTH.night + 2 + y * 0.01 + 0.004;
    if (full) {
      const puddles = [this.tarSkin('puddle'), this.tarSkin('puddle.2')];
      const cold = [this.coldSkin('puddle'), this.coldSkin('puddle.2')];
      const coldStamp = (i: number, x: number, y: number, size: number, depth: number): Phaser.GameObjects.Image => {
        const c = cold[i % 2];
        const img = this.tarStamp(c.skin, x, y, size, depth);
        return c.own ? img : img.setTint(TAR_COLD);
      };
      const ignite = this.fireSkin('ignite'), body = this.fireSkin('burn.body');
      const flame = this.tarSkin('flame');
      const flicker = (seed: number): number | undefined => (flame.strip ? Math.floor(now / (1000 / flame.strip.fps) + seed) % flame.strip.frames : undefined);
      // The footprints of those in the tar: small dark marks that sink away.
      for (const d of t.drips) {
        const k = 1 - (now - d.t0) / DRIP_MS;
        coldStamp(d.turn, wx(d.x) + (d.turn % 2 === 0 ? -3 : 3), wy(d.y) + 1, 0.2, GROUND).setAlpha(0.85 * Math.min(1, k * 1.6));
      }
      // The puddles where the globs came down: each spreads as it lands, lies, and sinks away in its last third.
      for (const p of t.puddles) {
        const age = (now - p.t0) / PUDDLE_MS;
        const grow = Math.min(1, (now - p.t0) / 180);
        const fade = age < 0.66 ? 1 : 1 - (age - 0.66) / 0.34;
        // Tar that does not burn has its own picture, with no embers in it.
        if (p.fire) { this.tarStamp(puddles[p.turn % 2], wx(p.x), wy(p.y) + 2, 0.5 + 0.4 * grow, GROUND + 0.2).setAlpha(fade).setFlipX(p.turn % 4 >= 2); this.tarFiery += 1; }
        else coldStamp(p.turn, wx(p.x), wy(p.y) + 2, 0.5 + 0.4 * grow, GROUND + 0.2).setAlpha(fade).setFlipX(p.turn % 4 >= 2);
      }
      // Those the tar holds stand in it; those of them alight have one small flame at their feet.
      for (const id of t.tarred) {
        const fig = this.units.get(id);
        if (!fig) continue;
        const x = wx(fig.x), y = wy(fig.y);
        coldStamp(id, x, y + 1, 0.42, GROUND + 0.1).setAlpha(0.9);
        if (!t.burning.has(id)) continue;
        if (t.ignited.has(id)) {
          // Set alight by a stone of fire: he burns all over — fire at both feet and up his back, larger for the moment he catches.
          const since = now - (t.caughtAt.get(id) ?? -1e9);
          const k = Math.max(0, 1 - since / CATCH_MS);
          if (body?.strip) {
            // The art's fire on a body, as tall as most of the figure; and its catching, once, at the feet.
            const tall = (fig.still.h * 0.62) / body.h;
            this.tarStamp(body, x, y + 3, tall, among(y), Math.floor(now / (1000 / body.strip.fps) + id) % body.strip.frames).setAlpha(0.95);
          } else {
            this.tarStamp(flame, x, y - 6, 1.5 + 0.9 * k, among(y) - 0.002, flicker(id + 2)).setAlpha(0.75).setBlendMode(Phaser.BlendModes.ADD);
            this.tarStamp(flame, x - 6, y + 3, 1 + 0.5 * k, among(y), flicker(id)).setAlpha(0.95);
            this.tarStamp(flame, x + 6, y + 4, 0.9 + 0.5 * k, among(y), flicker(id + 1)).setAlpha(0.95);
          }
          if (ignite?.strip && since < (ignite.strip.frames / ignite.strip.fps) * 1000) {
            this.tarStamp(ignite, x, y + 4, 1.5, among(y) + 0.001, Math.min(ignite.strip.frames - 1, Math.floor((since / 1000) * ignite.strip.fps))).setBlendMode(Phaser.BlendModes.ADD);
          }
          if (k > 0) {
            this.fx.fillStyle(0xffc060, 0.35 * k);
            this.fx.fillEllipse(x, y - 8, 34 + 26 * (1 - k), 22 + 16 * (1 - k));
          }
        } else this.tarStamp(flame, x + (id % 2 === 0 ? -5 : 5), y + 3, 0.8, among(y), flicker(id)).setAlpha(0.95);
        this.tarFlames += 1;
      }
      // The towers: the cauldron glows while anyone is within reach, its light breathing.
      for (const w of t.towers) {
        if (!w.active) continue;
        const b = this.buildings.get(w.spotId);
        const body = b?.imgs.length === 1 ? b.imgs[0] : null;
        const level = state.buildings[w.spotId]?.level ?? 1;
        const glow = body ? this.artSkin([level > 1 ? `building.tartower.${level}.glow` : 'building.tartower.glow', 'building.tartower.glow'], false) : null;
        const beat = 0.72 + 0.28 * Math.sin(now / 260 + w.x * 1.3);
        const kick = Math.max(0, 1 - (now - (t.kickAt.get(w.spotId) ?? -1e9)) / 260);
        if (glow && body) {
          // The art's own glow, the same size as the tower and laid over it.
          this.stamp(glow.key).setOrigin(body.originX, body.originY).setPosition(body.x, body.y).setScale(body.scaleX, body.scaleY)
            .setDepth(DEPTH.night + 2 + wy(w.y) * 0.01).setAlpha(Math.min(1, beat + 0.4 * kick));
        } else {
          const x = wx(w.x), y = wy(w.y - w.top);
          this.fx.fillStyle(0xff8a2a, 0.2 * beat);
          this.fx.fillEllipse(x, y, 30, 15);
          this.fx.fillStyle(0xffd27a, 0.28 * beat);
          this.fx.fillEllipse(x, y, 16, 8);
        }
        this.tarGlows += 1;
      }
    }
    // The throw: the tower starts, and a ring of heat leaves the cauldron.
    for (const w of t.towers) {
      const kick = now - (t.kickAt.get(w.spotId) ?? -1e9);
      if (kick >= 260) continue;
      const b = this.buildings.get(w.spotId);
      if (b && kick < 40) b.shakeUntil = Math.max(b.shakeUntil, now + 140);
      // (A ring of heat from tar that burns; tar that does not is thrown without one.)
      if (!full || !w.fire) continue;
      const k = kick / 260, x = wx(w.x), y = wy(w.y - w.top);
      this.fx.lineStyle(2.5 * (1 - k) + 0.5, 0xffb060, 0.7 * (1 - k));
      this.fx.strokeEllipse(x, y - 2 - 6 * k, 14 + 22 * k, 7 + 11 * k);
    }
    // The globs in the air: an arc from the cauldron to the one thrown at, tumbling as it goes.
    const glob = t.globs.length > 0 ? this.tarSkin('glob') : null;
    for (const g of t.globs) {
      const k = Math.min(1, (now - g.t0) / FLIGHT_MS);
      const gx = wx(g.x0 + (g.x1 - g.x0) * k);
      const ground = wy(g.y0 + (g.y1 - g.y0) * k);
      const lift = wy(g.up * (1 - k) + ARC_CELLS * Math.sin(Math.PI * k));
      const cool = g.fire ? null : this.coldSkin('glob');
      const ball = this.tarStamp(cool ? cool.skin : glob!, gx, ground - lift, 0.9 + 0.2 * Math.sin(Math.PI * k), AIR).setRotation(k * 7 + g.unitId);
      if (!cool) this.tarFiery += 1;
      else {
        if (!cool.own) ball.setTint(TAR_COLD);
        // Cold tar has no light of its own: a thin pale gleam goes with it, so that it is seen against the night.
        this.fx.lineStyle(1.5, 0xd8c8b0, 0.55);
        this.fx.strokeCircle(gx, ground - lift, 6.5);
      }
    }
    // The bursts, where each glob came down: the art's own frames once through, or the drawn one opening out.
    const splash = t.splashes.length > 0 ? this.tarSkin('splash') : null;
    for (const sp of t.splashes) {
      const k = Math.min(0.999, (now - sp.t0) / SPLASH_MS);
      const x = wx(sp.x), y = wy(sp.y);
      const cool = sp.fire ? null : this.coldSkin('splash');
      const pic = cool ? cool.skin : splash!;
      const burst = pic.strip ? this.tarStamp(pic, x, y + 3, 1.15, AIR - 1, Math.floor(k * pic.strip.frames))
        : this.tarStamp(pic, x, y, 0.45 + 0.85 * k, AIR - 1).setAlpha(1 - k * k);
      if (!cool) this.tarFiery += 1;
      else {
        if (!cool.own) burst.setTint(TAR_COLD);
        // The burst of cold tar, dark on the dark: a pale ring opens with it and is gone.
        this.fx.lineStyle(1.5, 0xd8c8b0, 0.6 * (1 - k));
        this.fx.strokeEllipse(x, y, 14 + 30 * k, 6 + 13 * k);
      }
    }
    // Where a stone of fire came down: the art's burst, once through.
    const boom = this.fireBursts.length > 0 ? this.fireSkin('firestone.burst') : null;
    for (let i = this.fireBursts.length - 1; i >= 0; i -= 1) {
      const fb = this.fireBursts[i];
      const dur = boom?.strip ? (boom.strip.frames / boom.strip.fps) * 1000 : 380;
      const k = (now - fb.t0) / dur;
      if (k >= 1 || k < 0) { this.fireBursts.splice(i, 1); continue; }
      const x = wx(fb.x), y = wy(fb.y);
      if (boom?.strip) this.tarStamp(boom, x, y + 6, 1.2, AIR - 2, Math.floor(k * boom.strip.frames));
      else {
        this.fx.fillStyle(0xffb040, 0.6 * (1 - k));
        this.fx.fillEllipse(x, y - 6, 30 + 50 * k, 20 + 30 * k);
      }
    }
    // The fire of a stone running through the tarred: a quick flash from one alight to the next.
    for (const r of t.runs) {
      const k = (now - r.t0) / RUN_MS;
      const up = CELL_H * 0.3;
      const x0 = wx(r.x0), y0 = wy(r.y0) - up, x1 = wx(r.x1), y1 = wy(r.y1) - up;
      const head = Math.min(1, k * 2.2), tail = Math.max(0, k * 2.2 - 1.2);
      this.fx.lineStyle(7, 0xff7a1a, 0.5 * (1 - k));
      this.fx.lineBetween(lerp(x0, x1, tail), lerp(y0, y1, tail), lerp(x0, x1, head), lerp(y0, y1, head));
      this.fx.lineStyle(3, 0xfff0a0, 0.95 * (1 - k));
      this.fx.lineBetween(lerp(x0, x1, tail), lerp(y0, y1, tail), lerp(x0, x1, head), lerp(y0, y1, head));
    }
  }

  spotMarkOf(spotId: string): string | null {
    return this.spotMarks.get(spotId) ?? null;
  }

  setShowHands(on: boolean): void {
    this.showHands = on;
  }

  get holdsShown(): readonly { enemy: number; hands: number; strong: boolean; reach: number }[] {
    return this.holdsNow;
  }

  get handsShown(): readonly { soldier: number; hands: number; used: number }[] {
    return this.handsNow;
  }

  setFocus(spotId: string | null): void {
    this.focus = spotId;
  }

  setGuide(cell: { x: number; y: number; w: number; h: number } | null): void {
    this.guide = cell ? { ...cell } : null;
  }
}

/** The view of one land. It lives through any number of battles on it. */
export function createBattleView(world: World): BattleView {
  return new PhaserBattleView(world);
}
