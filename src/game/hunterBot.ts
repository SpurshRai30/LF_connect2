import {
  computeDistanceMap,
  directionBetween,
  findShortestPath,
  type MazeMap,
} from './maze';
import {
  BOT_SPEED_RATIO,
  type BotPlan,
  type Cell,
  DIR_DELTA,
  type Direction,
  ESCAPE_SCORE,
  KEY_SCORE,
  type MatchState,
  sameCell,
} from './types';

/**
 * Computes the Hunter bot's route prediction and interception plan:
 * 1. Guess the player is heading to the nearest remaining key (or the exit once open).
 * 2. Compute the player's shortest BFS path there.
 * 3. Find the earliest square along that path the bot can reach at or before
 *    the player (accounting for the bot's slightly slower speed ratio).
 * 4. If no intercept square exists, chase the player directly.
 */
export function planBotMove(
  maze: MazeMap,
  player: Cell,
  bot: Cell,
  remainingKeys: Cell[],
  exitOpen: boolean,
  botMoveCredit: number
): BotPlan {
  // Choose nearest remaining key, or exit once all keys are held.
  const playerDist = computeDistanceMap(maze, player, exitOpen);
  let targetCell: Cell = maze.exitCell;
  let targetType: 'key' | 'exit' = 'exit';

  if (remainingKeys.length > 0) {
    targetType = 'key';
    let bestDist = Infinity;
    for (const k of remainingKeys) {
      const d = playerDist[k.row][k.col];
      if (d < bestDist) {
        bestDist = d;
        targetCell = k;
      }
    }
  }

  const predictedPlayerPath = findShortestPath(maze, player, targetCell, exitOpen);

  // Bot cannot walk outside the locked exit gate.
  const botDist = computeDistanceMap(maze, bot, false);

  let interceptPoint: Cell | null = null;
  let interceptStepsAway: number | null = null;

  // Scan along the player's predicted route (skip index 0 = player's current square)
  for (let i = 1; i < predictedPlayerPath.length; i++) {
    const candidate = predictedPlayerPath[i];
    // Skip exit tile if bot can't stand inside the locked archway
    const dBot = botDist[candidate.row][candidate.col];
    if (!Number.isFinite(dBot)) continue;

    // Estimated bot steps completed by the time the player takes `i` moves
    const botReach = Math.floor(botMoveCredit + i * BOT_SPEED_RATIO);
    if (dBot <= botReach) {
      interceptPoint = candidate;
      interceptStepsAway = i;
      break;
    }
  }

  if (interceptPoint !== null) {
    const botPath = findShortestPath(maze, bot, interceptPoint, false);
    const nextStep = botPath.length > 1 ? botPath[1] : null;
    return {
      mode: 'intercept',
      targetType,
      targetCell,
      predictedPlayerPath,
      interceptPoint,
      interceptStepsAway,
      botPath,
      nextStep,
    };
  }

  // Fallback: no intercept point reachable in time — chase the player directly.
  const directPath = findShortestPath(maze, bot, player, false);
  const nextStep = directPath.length > 1 ? directPath[1] : null;
  return {
    mode: 'chase',
    targetType,
    targetCell,
    predictedPlayerPath,
    interceptPoint: null,
    interceptStepsAway: null,
    botPath: directPath,
    nextStep,
  };
}

export function createInitialMatch(
  maze: MazeMap,
  preserveShowRoute = true
): MatchState {
  const remainingKeys = maze.keySpawns.map((k) => ({ ...k }));
  const botPlan = planBotMove(
    maze,
    maze.playerStart,
    maze.botStart,
    remainingKeys,
    false,
    0
  );
  return {
    player: { ...maze.playerStart },
    playerFacing: 'right',
    bot: { ...maze.botStart },
    botFacing: botPlan.nextStep
      ? (directionBetween(maze.botStart, botPlan.nextStep) ?? 'left')
      : 'left',
    botMoveCredit: 0,
    remainingKeys,
    keysCollected: 0,
    totalKeys: maze.keySpawns.length,
    exitOpen: false,
    exitCell: { ...maze.exitCell },
    score: 0,
    moves: 0,
    phase: 'PLAYING',
    botPlan,
    showRoute: preserveShowRoute,
  };
}

export interface StepResult {
  state: MatchState;
  moved: boolean;
  collectedKey: Cell | null;
  exitJustOpened: boolean;
  botMovedFrom: Cell | null;
  botPausedStep: boolean;
}

export function stepPlayer(
  maze: MazeMap,
  prev: MatchState,
  dir: Direction
): StepResult {
  if (prev.phase !== 'PLAYING') {
    return {
      state: prev,
      moved: false,
      collectedKey: null,
      exitJustOpened: false,
      botMovedFrom: null,
      botPausedStep: false,
    };
  }

  const d = DIR_DELTA[dir];
  const nextCol = prev.player.col + d.col;
  const nextRow = prev.player.row + d.row;

  // Reject walls or closed exit
  const inBounds =
    nextCol >= 0 && nextCol < maze.cols && nextRow >= 0 && nextRow < maze.rows;
  const blockedByWall = !inBounds || maze.walls[nextRow][nextCol];
  const blockedByClosedExit =
    !prev.exitOpen &&
    nextCol === maze.exitCell.col &&
    nextRow === maze.exitCell.row;

  if (blockedByWall || blockedByClosedExit) {
    return {
      state: { ...prev, playerFacing: dir },
      moved: false,
      collectedKey: null,
      exitJustOpened: false,
      botMovedFrom: null,
      botPausedStep: false,
    };
  }

  const nextPlayer: Cell = { col: nextCol, row: nextRow };
  let remainingKeys = prev.remainingKeys;
  let keysCollected = prev.keysCollected;
  let exitOpen = prev.exitOpen;
  let score = prev.score;
  let collectedKey: Cell | null = null;
  let exitJustOpened = false;

  // Check key collection
  const keyIdx = remainingKeys.findIndex((k) => sameCell(k, nextPlayer));
  if (keyIdx !== -1) {
    collectedKey = remainingKeys[keyIdx];
    remainingKeys = remainingKeys.filter((_, i) => i !== keyIdx);
    keysCollected += 1;
    score += KEY_SCORE;
    if (remainingKeys.length === 0 && !exitOpen) {
      exitOpen = true;
      exitJustOpened = true;
    }
  }

  const moves = prev.moves + 1;

  // Check Win: player stepped onto the open exit
  if (exitOpen && sameCell(nextPlayer, maze.exitCell)) {
    score += ESCAPE_SCORE;
    const plan = planBotMove(
      maze,
      nextPlayer,
      prev.bot,
      remainingKeys,
      exitOpen,
      prev.botMoveCredit
    );
    return {
      state: {
        ...prev,
        player: nextPlayer,
        playerFacing: dir,
        remainingKeys,
        keysCollected,
        exitOpen,
        score,
        moves,
        phase: 'WON',
        botPlan: plan,
      },
      moved: true,
      collectedKey,
      exitJustOpened,
      botMovedFrom: null,
      botPausedStep: false,
    };
  }

  // Check Loss: player stepped straight onto the bot's square
  if (sameCell(nextPlayer, prev.bot)) {
    const plan = planBotMove(
      maze,
      nextPlayer,
      prev.bot,
      remainingKeys,
      exitOpen,
      prev.botMoveCredit
    );
    return {
      state: {
        ...prev,
        player: nextPlayer,
        playerFacing: dir,
        remainingKeys,
        keysCollected,
        exitOpen,
        score,
        moves,
        phase: 'LOST',
        botPlan: plan,
      },
      moved: true,
      collectedKey,
      exitJustOpened,
      botMovedFrom: null,
      botPausedStep: false,
    };
  }

  // Update the bot's prediction after the player's move (PRD requirement!)
  let botCredit = prev.botMoveCredit + BOT_SPEED_RATIO;
  let nextBot = prev.bot;
  let nextBotFacing = prev.botFacing;
  let botMovedFrom: Cell | null = null;
  let botPausedStep = false;

  const planBeforeBotStep = planBotMove(
    maze,
    nextPlayer,
    prev.bot,
    remainingKeys,
    exitOpen,
    botCredit
  );

  if (botCredit >= 1.0 && planBeforeBotStep.nextStep) {
    botCredit -= 1.0;
    botMovedFrom = prev.bot;
    nextBot = planBeforeBotStep.nextStep;
    nextBotFacing = directionBetween(prev.bot, nextBot) ?? prev.botFacing;
  } else {
    botPausedStep = true;
  }

  // Check Loss: bot stepped onto the player's square
  const caught = sameCell(nextBot, nextPlayer);

  // Recompute plan from bot's new position so overlay reflects next move cleanly
  const finalPlan = planBotMove(
    maze,
    nextPlayer,
    nextBot,
    remainingKeys,
    exitOpen,
    botCredit
  );

  return {
    state: {
      ...prev,
      player: nextPlayer,
      playerFacing: dir,
      bot: nextBot,
      botFacing: nextBotFacing,
      botMoveCredit: botCredit,
      remainingKeys,
      keysCollected,
      exitOpen,
      score,
      moves,
      phase: caught ? 'LOST' : 'PLAYING',
      botPlan: finalPlan,
    },
    moved: true,
    collectedKey,
    exitJustOpened,
    botMovedFrom,
    botPausedStep,
  };
}
