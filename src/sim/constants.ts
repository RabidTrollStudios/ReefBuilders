// Fixed sizes and rates for the simulation. Everything in the sim is an integer.

/** Lagoon width and height in tiles (side-on cross-section). */
export const W = 96;
export const H = 36;
/** Sub-tile units: positions are stored in 1/SUB of a tile. */
export const SUB = 64;
/** First water row; rows above it are air. */
export const SURFACE = 4;

export const TICKS_PER_SECOND = 10;
/** One in-game day, in ticks (four minutes at normal speed). */
export const DAY = 2400;
/** Night starts this far into the day and lasts until the day ends. */
export const NIGHT_START = 1750;
/** Days per season. */
export const SEASON_DAYS = 6;
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;

/** Every water value is kept on a 0..1000 scale. */
export const MAX_VALUE = 1000;
/** Ocean values update every this many ticks. */
export const OCEAN_EVERY = 5;
/** Coral and algae update every this many ticks. */
export const CORAL_EVERY = 20;
/** Reef health is recomputed every this many ticks. */
export const HEALTH_EVERY = 50;

export const BATTERY_MAX = 3000;
export const DRAIN_MOVE = 1;
export const DRAIN_WORK = 1;
export const DRAIN_WAIT = 1;
export const CHARGE_RATE = 30;
/** Bot speed in sub-tile units per tick. */
export const BOT_SPEED = 10;
/** Ticks a flat bot takes to sink one tile. */
export const SINK_TICKS = 6;

/** Ticks of work for each action once a bot reaches its target. */
export const WORK_TICKS = {
  pickUp: 8,
  drop: 6,
  plant: 24,
  harvest: 30,
  clean: 40,
  build: 20,
  lure: 10,
  scare: 16,
  signal: 4,
  rescue: 18,
  recharge: 0,
  wait: 0,
} as const;

/** Nursery slots grow a fragment in this many ticks with good water. */
export const FRAGMENT_GROW = 600;
/** Limestone a blueprint needs before it is built. */
export const BUILD_COST = {
  dock: 0,
  depot: 0,
  nursery: 4,
  spot: 0,
  lure: 0,
  station: 3,
  oysterBed: 2,
  shellRack: 2,
  baffle: 3,
} as const;

/** Signals are heard for this many ticks after they are sent. */
export const SIGNAL_LIFE = 60;
/** Light flashes reach this many tiles. */
export const SIGNAL_RANGE = 14;

/** Reef health (0..100) needed to count as healed, and the level that loses it again. */
export const HEALED_AT = 75;
export const UNHEALED_BELOW = 60;
/** Health must stay at or above HEALED_AT this long before the reef counts as healed. */
export const HEALED_HOLD = 600;

/** The player's hand waits this many ticks between actions. */
export const HAND_COOLDOWN = 8;
/** How many trace lines each bot keeps. */
export const TRACE_LINES = 8;
