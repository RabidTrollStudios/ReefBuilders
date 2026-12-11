// Shared data shapes. The World is plain data so it can be saved, hashed and replayed.

export type Terrain = 0 | 1 | 2 | 3;
export const AIR: Terrain = 0;
export const WATER: Terrain = 1;
export const SAND: Terrain = 2;
export const ROCK: Terrain = 3;

export type WaterValue = 'temp' | 'light' | 'oxygen' | 'nutrients' | 'murk';
export const WATER_VALUES: readonly WaterValue[] = ['temp', 'light', 'oxygen', 'nutrients', 'murk'];

export type ItemKind = 'fragment' | 'net' | 'plastic' | 'limestone' | 'shell' | 'battery' | 'food';
export const ITEM_KINDS: readonly ItemKind[] = ['fragment', 'net', 'plastic', 'limestone', 'shell', 'battery', 'food'];

export interface FloorItem {
  id: number;
  kind: ItemKind;
  tile: number;
}

export type StructureKind =
  | 'dock'
  | 'depot'
  | 'nursery'
  | 'spot'
  | 'lure'
  | 'station'
  | 'oysterBed'
  | 'shellRack'
  | 'baffle';

export interface Structure {
  id: number;
  kind: StructureKind;
  tile: number;
  /** Blueprints are false until enough limestone arrives. */
  built: boolean;
  /** Limestone delivered so far (blueprints only). */
  have: number;
  /**
   * Per-slot state. Nursery: growth of each fragment (0..FRAGMENT_GROW, -1 = empty).
   * Dock: bot id charging in each slot (-1 = free). Spot: 1 when planted.
   */
  slots: number[];
  /** Food left at a lure, spare shells on a rack. */
  stock: number;
}

export type Species = 'parrotfish' | 'urchin' | 'shrimp' | 'oyster' | 'crab' | 'turtle' | 'otter' | 'octopus';
export const SPECIES: readonly Species[] = ['parrotfish', 'urchin', 'shrimp', 'oyster', 'crab', 'turtle', 'otter', 'octopus'];

export interface Animal {
  id: number;
  species: Species;
  x: number;
  y: number;
  state: string;
  /** Ticks left in the current state, or a general-purpose counter. */
  timer: number;
  /** Tile, item or animal id the animal is heading for (-1 for none). */
  target: number;
  /** 0..1000; low food makes most species leave the lagoon. */
  fed: number;
  /** Hermit crabs: shell size 1..4. Others: 0. */
  shell: number;
  facing: 1 | -1;
  /** Den, station or bed tile. */
  home: number;
  carrying: ItemKind | null;
  /** What it is waiting for, for the waiting report ('' when not waiting). */
  wants: string;
}

export type ActionKind =
  | 'pickUp'
  | 'drop'
  | 'plant'
  | 'harvest'
  | 'clean'
  | 'build'
  | 'recharge'
  | 'lure'
  | 'scare'
  | 'signal'
  | 'rescue'
  | 'wait';
export const ACTION_KINDS: readonly ActionKind[] = [
  'pickUp',
  'drop',
  'plant',
  'harvest',
  'clean',
  'build',
  'recharge',
  'lure',
  'scare',
  'signal',
  'rescue',
  'wait',
];

export type Channel = 'red' | 'blue' | 'green' | 'yellow';
export const CHANNELS: readonly Channel[] = ['red', 'blue', 'green', 'yellow'];

export type CondKind = 'battery' | 'carrying' | 'available' | 'count' | 'water' | 'night' | 'signal';
export const COND_KINDS: readonly CondKind[] = ['battery', 'carrying', 'available', 'count', 'water', 'night', 'signal'];

export type CountWhat = Species | 'bots' | 'nets' | 'algae' | 'flatBots';

export interface Condition {
  kind: CondKind;
  /** carrying: an item, 'anything' or 'nothing'. available: an item. */
  item?: ItemKind | 'anything' | 'nothing';
  what?: CountWhat;
  op?: '<' | '>';
  n?: number;
  value?: WaterValue;
  channel?: Channel;
}

export type BlockKind = 'start' | 'end' | 'action' | 'if';

export interface Block {
  id: number;
  kind: BlockKind;
  row: number;
  col: number;
  action?: ActionKind;
  /** pickUp / drop item kind. */
  item?: ItemKind;
  channel?: Channel;
  /** wait duration in ticks. */
  ticks?: number;
  cond?: Condition;
  /** Next block for start and action blocks (-1 for none, which acts as End). */
  next: number;
  /** If blocks only. */
  yes: number;
  no: number;
}

export interface Program {
  id: number;
  name: string;
  blocks: Block[];
  nextBlockId: number;
}

export type BotPhase = 'idle' | 'moving' | 'working' | 'waiting' | 'charging' | 'flat' | 'paused';

export interface TraceEntry {
  tick: number;
  text: string;
}

export interface Bot {
  id: number;
  name: string;
  x: number;
  y: number;
  battery: number;
  cargo: ItemKind | null;
  program: number;
  /** Settings: home dock structure id, work zone id, nursery structure id (-1 = any). */
  dock: number;
  zone: number;
  nursery: number;
  /** Current block id (-1 = before Start). */
  block: number;
  phase: BotPhase;
  /** Target tile for movement and work (-1 for none). */
  target: number;
  /** Id of the structure, item, bot or animal being worked on (-1 for none). */
  targetId: number;
  path: number[];
  work: number;
  /** Ticks spent waiting on the current block. */
  waited: number;
  waitReason: string;
  facing: 1 | -1;
  trace: TraceEntry[];
  laps: number;
}

export interface Zone {
  id: number;
  name: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface SignalPulse {
  channel: Channel;
  tile: number;
  tick: number;
}

export type EventKind = 'heatwave' | 'storm' | 'runoff' | 'trash';

export interface ActiveEvent {
  kind: EventKind;
  start: number;
  end: number;
}

export interface NewsEntry {
  tick: number;
  text: string;
  tone: 'good' | 'bad' | 'info';
}

export interface CoralLayer {
  /** 0 = no living coral; otherwise health 1..1000. */
  health: Int16Array;
  /** Size 0..1000. */
  growth: Int16Array;
  /** 1 where a dead coral skeleton remains. */
  dead: Uint8Array;
  /** Algae cover 0..1000. */
  algae: Int16Array;
  /** 0 branching, 1 brain, 2 fan. */
  kind: Uint8Array;
  /** Limestone ready to harvest, 0..1000; regrows fastest at half. */
  stock: Int16Array;
}

export interface Hand {
  item: ItemKind | null;
  cooldown: number;
}

export interface World {
  seed: number;
  tick: number;
  rng: number;
  terrain: Uint8Array;
  /** Row of the first solid tile in each column. */
  floor: Int16Array;
  water: Record<WaterValue, Int16Array>;
  flowX: Int8Array;
  flowY: Int8Array;
  coral: CoralLayer;
  items: FloorItem[];
  structures: Structure[];
  bots: Bot[];
  animals: Animal[];
  programs: Program[];
  zones: Zone[];
  stock: Record<ItemKind, number>;
  signals: SignalPulse[];
  events: ActiveEvent[];
  news: NewsEntry[];
  /** Commands applied so far, for exact replay. */
  log: string[];
  /** 0..100. */
  health: number;
  healed: boolean;
  healthyTicks: number;
  /** Most limestone ever harvested in one day, for the harvest-pressure warning. */
  harvestedToday: number;
  hand: Hand;
  nextId: number;
  /** Tile the river-mouth runoff enters at. */
  runoffTile: number;
  /** Damaged area the player is restoring. */
  target: Zone;
}
