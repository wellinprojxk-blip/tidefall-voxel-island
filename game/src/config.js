// The numbers TIDEFALL is balanced around: the world's size, the tide's swing, the block palette and
// what each action is worth. Every other module reads these and nothing here reads another module.

export const WORLD = { x: 48, y: 40, z: 48 };
export const CHUNK = 16;

// The sea breathes through one 96-second cycle: 42 s in, a 6 s high slack, 42 s out, a 6 s low slack.
export const SEA = {
  low: 4.6,
  high: 10.8,
  rise: 42,
  holdHigh: 6,
  fall: 42,
  holdLow: 6,
};

export const CYCLE = SEA.rise + SEA.holdHigh + SEA.fall + SEA.holdLow;

export const GOAL = {
  pearls: 8,
  towerBlocks: 10,
  towerTop: Math.ceil(SEA.high + 10),
  reach: 6,
};

export const SCORE = { pearl: 100, mine: 5, place: 2, cycle: 50 };

export const B = {
  AIR: 0,
  SAND: 1,
  WET_SAND: 2,
  STONE: 3,
  WOOD: 4,
  LEAF: 5,
  CORAL: 6,
  GLASS: 7,
  SEAGRASS: 8,
  PALM_LOG: 9,
  PALM_LEAF: 10,
  SHELL: 11,
  PEARL: 12,
  BEDROCK: 13,
};

const def = (name, color, options = {}) => ({
  name,
  color,
  solid: options.solid !== false,
  opaque: options.opaque !== false,
  translucent: options.translucent === true,
  breakable: options.breakable !== false,
});

// Own palette: warm dune sand, wet slate sand, cool basalt, sun-bleached planks, palm green, coral
// pink, pale lagoon glass. No texture files, no borrowed art.
export const BLOCKS = {
  [B.AIR]: def('air', 0x000000, { solid: false, opaque: false, breakable: false }),
  [B.SAND]: def('PASIR', 0xe8d09a),
  [B.WET_SAND]: def('PASIR BASAH', 0xb0925f),
  [B.STONE]: def('BATU', 0x7d8b93),
  [B.WOOD]: def('KAYU', 0xb47b46),
  [B.LEAF]: def('DAUN', 0x53a06a),
  [B.CORAL]: def('KARANG', 0xe6707f),
  [B.GLASS]: def('KACA', 0xbfe9ef, { solid: true, opaque: false, translucent: true }),
  [B.SEAGRASS]: def('RUMPUT LAUT', 0x2f8a70, { solid: false, opaque: false, breakable: false }),
  [B.PALM_LOG]: def('BATANG PALM', 0x8f6a45),
  [B.PALM_LEAF]: def('DAUN PALM', 0x3e8a57),
  [B.SHELL]: def('KERANG', 0xf3dde2),
  [B.PEARL]: def('MUTIARA', 0xf8fbff),
  [B.BEDROCK]: def('DASAR', 0x3f464e, { breakable: false }),
};

export const HOTBAR = [B.SAND, B.STONE, B.WOOD, B.LEAF, B.CORAL, B.GLASS];

export const START_INVENTORY = {
  [B.SAND]: 32,
  [B.STONE]: 32,
  [B.WOOD]: 40,
  [B.LEAF]: 16,
  [B.CORAL]: 12,
  [B.GLASS]: 24,
};

export const STORAGE_KEY = 'tidefall.best.v1';
