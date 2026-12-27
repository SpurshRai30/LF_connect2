export interface Cell {
  col: number;
  row: number;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

export type GamePhase = 'PLAYING' | 'WON' | 'LOST';

export type BotMode = 'intercept' | 'chase';

export interface BotPlan {
  mode: BotMode;
  targetType: 'key' | 'exit';
  targetCell: Cell;
  /** Shortest BFS path from player's current square to targetCell (starts at player pos). */
  predictedPlayerPath: Cell[];
  /** Point where the bot aims to cut off the player (null if chasing directly). */
  interceptPoint: Cell | null;
  /** Number of player steps from current player pos to interceptPoint. */
  interceptStepsAway: number | null;
  /** Shortest BFS path from bot's current square to its destination (starts at bot pos). */
  botPath: Cell[];
  /** Immediate next square the bot will step onto (null if already on destination). */
  nextStep: Cell | null;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MatchState {
  player: Cell;
  playerFacing: Direction;
  bot: Cell;
  botFacing: Direction;
  /** Accumulator for slower bot speed (moves when >= 1.0). */
  botMoveCredit: number;
  /** Keys remaining on the map. */
  remainingKeys: Cell[];
  keysCollected: number;
  totalKeys: number;
  exitOpen: boolean;
  exitCell: Cell;
  score: number;
  moves: number;
  phase: GamePhase;
  botPlan: BotPlan;
  showRoute: boolean;
}

export const KEY_SCORE = 100;
export const ESCAPE_SCORE = 300;
/** Bot moves at ~67% of the player's step rate (2 bot steps per 3 player moves). */
export const BOT_SPEED_RATIO = 0.67;

export function cellKey(c: Cell): string {
  return `${c.col},${c.row}`;
}

export function sameCell(a: Cell, b: Cell): boolean {
  return a.col === b.col && a.row === b.row;
}

export const DIR_DELTA: Record<Direction, Cell> = {
  up: { col: 0, row: -1 },
  down: { col: 0, row: 1 },
  left: { col: -1, row: 0 },
  right: { col: 1, row: 0 },
};
