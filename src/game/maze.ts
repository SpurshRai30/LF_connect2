import { type Cell, cellKey, DIR_DELTA, type Direction, sameCell } from './types';

export interface MazeMap {
  cols: number;
  rows: number;
  walls: boolean[][];
  playerStart: Cell;
  botStart: Cell;
  keySpawns: Cell[];
  exitCell: Cell;
}

// 15 x 11 looped architectural maze crafted specifically so the Hunter can
// take flanking shortcuts across inner corridors to intercept the Prey.
const RAW_MAZE = [
  '#######E#######',
  '#P...#...#...K#',
  '#.##...#...##.#',
  '#.#..#.#.#..#.#',
  '#...##...##...#',
  '##.#...#...#.##',
  '#...#.###.#...#',
  '#.#....K....#.#',
  '#.##.#...#.##.#',
  '#K...#...#...B#',
  '###############',
];

export function loadMaze(): MazeMap {
  const rows = RAW_MAZE.length;
  const cols = RAW_MAZE[0].length;
  const walls: boolean[][] = [];
  let playerStart: Cell = { col: 1, row: 1 };
  let botStart: Cell = { col: cols - 2, row: rows - 2 };
  let exitCell: Cell = { col: 7, row: 0 };
  const keySpawns: Cell[] = [];

  for (let row = 0; row < rows; row++) {
    const line = RAW_MAZE[row];
    const wallRow: boolean[] = [];
    for (let col = 0; col < cols; col++) {
      const ch = line[col];
      wallRow.push(ch === '#');
      if (ch === 'P') playerStart = { col, row };
      else if (ch === 'B') botStart = { col, row };
      else if (ch === 'K') keySpawns.push({ col, row });
      else if (ch === 'E') exitCell = { col, row };
    }
    walls.push(wallRow);
  }

  return { cols, rows, walls, playerStart, botStart, keySpawns, exitCell };
}

export function isInBounds(maze: MazeMap, col: number, row: number): boolean {
  return col >= 0 && col < maze.cols && row >= 0 && row < maze.rows;
}

export function isWalkable(
  maze: MazeMap,
  col: number,
  row: number,
  exitOpen: boolean
): boolean {
  if (!isInBounds(maze, col, row)) return false;
  if (maze.walls[row][col]) return false;
  if (!exitOpen && col === maze.exitCell.col && row === maze.exitCell.row) {
    return false;
  }
  return true;
}

export function getNeighbors(
  maze: MazeMap,
  cell: Cell,
  exitOpen: boolean
): Cell[] {
  const out: Cell[] = [];
  const order: Direction[] = ['up', 'right', 'down', 'left'];
  for (const dir of order) {
    const d = DIR_DELTA[dir];
    const nc = cell.col + d.col;
    const nr = cell.row + d.row;
    if (isWalkable(maze, nc, nr, exitOpen)) {
      out.push({ col: nc, row: nr });
    }
  }
  return out;
}

/**
 * Shortest BFS path from start to goal, inclusive of both endpoints.
 * Returns [] if unreachable.
 */
export function findShortestPath(
  maze: MazeMap,
  start: Cell,
  goal: Cell,
  exitOpen: boolean
): Cell[] {
  if (sameCell(start, goal)) return [start];
  const queue: Cell[] = [start];
  const visited = new Set<string>([cellKey(start)]);
  const parent = new Map<string, Cell>();

  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++];
    for (const next of getNeighbors(maze, curr, exitOpen)) {
      const k = cellKey(next);
      if (visited.has(k)) continue;
      visited.add(k);
      parent.set(k, curr);
      if (sameCell(next, goal)) {
        const path: Cell[] = [goal];
        let step: Cell | undefined = curr;
        while (step) {
          path.push(step);
          step = parent.get(cellKey(step));
        }
        path.reverse();
        return path;
      }
      queue.push(next);
    }
  }
  return [];
}

/**
 * Computes BFS shortest-path distance map from `origin` to every reachable cell.
 */
export function computeDistanceMap(
  maze: MazeMap,
  origin: Cell,
  exitOpen: boolean
): number[][] {
  const dist: number[][] = Array.from({ length: maze.rows }, () =>
    Array(maze.cols).fill(Infinity)
  );
  if (!isWalkable(maze, origin.col, origin.row, exitOpen)) return dist;

  dist[origin.row][origin.col] = 0;
  const queue: Cell[] = [origin];
  let head = 0;

  while (head < queue.length) {
    const curr = queue[head++];
    const d = dist[curr.row][curr.col];
    for (const next of getNeighbors(maze, curr, exitOpen)) {
      if (dist[next.row][next.col] === Infinity) {
        dist[next.row][next.col] = d + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

export function directionBetween(from: Cell, to: Cell): Direction | null {
  const dc = to.col - from.col;
  const dr = to.row - from.row;
  if (Math.abs(dc) >= Math.abs(dr)) {
    if (dc > 0) return 'right';
    if (dc < 0) return 'left';
  } else {
    if (dr > 0) return 'down';
    if (dr < 0) return 'up';
  }
  return null;
}
