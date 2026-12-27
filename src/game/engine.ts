import {
  createPaperPattern,
  drawBotToken,
  drawExitGate,
  drawHudKeyIcon,
  drawKey,
  drawPlayerToken,
  PALETTE,
  roundedRectPath,
} from './artwork';
import { createInitialMatch, stepPlayer } from './hunterBot';
import { loadMaze, type MazeMap } from './maze';
import { soundFX } from './sound';
import {
  type Cell,
  type Direction,
  type MatchState,
  type Rect,
  sameCell,
} from './types';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  rot: number;
  vrot: number;
  gravity: number;
  shape: 'circle' | 'rect';
}

interface FloatingTag {
  text: string;
  x: number;
  y: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
}

interface Layout {
  w: number;
  h: number;
  compact: boolean;
  showDpad: boolean;
  padX: number;
  // Top bar
  titleX: number;
  titleY: number;
  hudY: number;
  keysGroupX: number;
  scoreX: number;
  routeBtn: Rect;
  muteBtn: Rect;
  restartBtn: Rect;
  // Maze board
  boardX: number;
  boardY: number;
  boardW: number;
  boardH: number;
  cellSize: number;
  // Status strip below maze
  statusY: number;
  // Optional mobile touch D-pad
  dpadBtns: Record<Direction, Rect> | null;
  // End modal
  modalRect: Rect;
  modalRestartBtn: Rect;
}

const FONT_UI =
  '"Avenir Next", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
const FONT_MONO =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function hitRect(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class HunterPreyEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private paperPattern: CanvasPattern | null = null;
  private reducedMotion = false;
  private coarsePointer = false;

  private maze: MazeMap = loadMaze();
  private state: MatchState = createInitialMatch(this.maze, true);
  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;

  // Smooth visual glide positions in grid coords
  private playerVis = { x: 0, y: 0 };
  private botVis = { x: 0, y: 0 };
  private exitOpenProgress = 0;
  private bumpOffset = { x: 0, y: 0 };
  private shakeTimer = 0;
  private modalAlpha = 0;
  private confettiTimer = 0;

  // Held key repeat state
  private heldDir: Direction | null = null;
  private heldDirs: Direction[] = [];
  private repeatTimer = 0;
  private readonly initialRepeatDelay = 0.19;
  private readonly holdRepeatInterval = 0.145;

  // Pointer & swipe state
  private hoverTarget: string | null = null;
  private pressedTarget: string | null = null;
  private swipeStart: { x: number; y: number; active: boolean } | null = null;

  // Effects
  private particles: Particle[] = [];
  private tags: FloatingTag[] = [];

  private layout!: Layout;
  private dpr = 1;

  private onStateChange?: (info: {
    keysCollected: number;
    totalKeys: number;
    score: number;
    phase: MatchState['phase'];
    showRoute: boolean;
    muted: boolean;
    announcement: string;
  }) => void;

  constructor(
    canvas: HTMLCanvasElement,
    onStateChange?: HunterPreyEngine['onStateChange']
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not acquire 2D canvas context.');
    this.ctx = ctx;
    this.onStateChange = onStateChange;

    if (typeof window !== 'undefined') {
      this.reducedMotion =
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      this.coarsePointer =
        window.matchMedia?.('(pointer: coarse)').matches ?? false;
    }

    this.paperPattern = createPaperPattern(this.ctx);
    this.playerVis = { x: this.state.player.col, y: this.state.player.row };
    this.botVis = { x: this.state.bot.col, y: this.state.bot.row };

    this.resize();
    this.bindEvents();
    this.emitState(
      'Hunter and Prey ready. Collect 3 keys and reach the exit. Use arrow keys or WASD to move.'
    );
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private handleBlur = (): void => {
    this.heldDir = null;
    this.heldDirs = [];
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointerleave', this.handlePointerCancel);
    this.canvas.addEventListener('pointercancel', this.handlePointerCancel);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointerleave', this.handlePointerCancel);
    this.canvas.removeEventListener('pointercancel', this.handlePointerCancel);
  }

  private handleResize = (): void => {
    this.resize();
  };

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(480, Math.floor(rect.height || window.innerHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.layout = this.computeLayout(w, h);
  }

  private computeLayout(w: number, h: number): Layout {
    const compact = w < 720;
    const showDpad = compact || (this.coarsePointer && h > w * 0.9);
    const padX = compact ? 14 : Math.max(24, Math.round(w * 0.04));
    const cx = w / 2;

    const btnH = compact ? 36 : 36;
    const muteW = btnH;
    const restartW = compact ? 80 : 90;
    const routeW = compact ? 104 : 122;
    const topY = compact ? 14 : 18;

    const maxBarW = Math.min(1040, w - padX * 2);
    const barLeft = cx - maxBarW / 2;
    const barRight = barLeft + maxBarW;

    const restartBtn: Rect = { x: barRight - restartW, y: topY, w: restartW, h: btnH };
    const muteBtn: Rect = { x: restartBtn.x - 8 - muteW, y: topY, w: muteW, h: btnH };
    const routeBtn: Rect = {
      x: compact ? barLeft : muteBtn.x - 8 - routeW,
      y: compact ? topY + btnH + 10 : topY,
      w: routeW,
      h: compact ? 34 : btnH,
    };

    const titleX = barLeft;
    const titleY = topY + btnH / 2;
    const hudY = compact ? topY + btnH + 27 : topY + btnH / 2;
    const keysGroupX = compact ? barRight - 146 : cx - 32;
    const scoreX = compact ? barRight : cx + 64;

    // Reserve space below maze for live prediction status + optional D-pad
    const headerBottom = compact ? topY + btnH + 54 : topY + btnH + 18;
    const statusH = compact ? 52 : 54;
    const dpadSize = compact ? Math.min(54, Math.max(44, Math.floor((h * 0.22 - 14) / 3))) : 48;
    const dpadGap = 6;
    const dpadH = showDpad ? dpadSize * 2 + dpadGap + 18 : 0;
    const bottomPad = compact ? 14 : 16;

    const availW = w - padX * 2;
    const availH = Math.max(180, h - headerBottom - statusH - dpadH - bottomPad);

    const cellSize = Math.max(
      18,
      Math.floor(Math.min(availW / this.maze.cols, availH / this.maze.rows))
    );
    const boardW = cellSize * this.maze.cols;
    const boardH = cellSize * this.maze.rows;
    const boardX = Math.round(cx - boardW / 2);
    const boardY = Math.round(headerBottom + (availH - boardH) * (showDpad ? 0.38 : 0.48));

    const statusY = boardY + boardH + (compact ? 14 : 18);

    let dpadBtns: Record<Direction, Rect> | null = null;
    if (showDpad) {
      const dTop = h - bottomPad - (dpadSize * 2 + dpadGap);
      dpadBtns = {
        up: { x: cx - dpadSize / 2, y: dTop, w: dpadSize, h: dpadSize },
        left: { x: cx - dpadSize * 1.5 - dpadGap, y: dTop + dpadSize + dpadGap, w: dpadSize, h: dpadSize },
        down: { x: cx - dpadSize / 2, y: dTop + dpadSize + dpadGap, w: dpadSize, h: dpadSize },
        right: { x: cx + dpadSize * 0.5 + dpadGap, y: dTop + dpadSize + dpadGap, w: dpadSize, h: dpadSize },
      };
    }

    const modalW = Math.min(390, w - 36);
    const modalH = 266;
    const modalRect: Rect = {
      x: cx - modalW / 2,
      y: h / 2 - modalH / 2,
      w: modalW,
      h: modalH,
    };
    const modalBtnW = 180;
    const modalBtnH = 46;
    const modalRestartBtn: Rect = {
      x: cx - modalBtnW / 2,
      y: modalRect.y + modalH - 30 - modalBtnH,
      w: modalBtnW,
      h: modalBtnH,
    };

    return {
      w,
      h,
      compact,
      showDpad,
      padX,
      titleX,
      titleY,
      hudY,
      keysGroupX,
      scoreX,
      routeBtn,
      muteBtn,
      restartBtn,
      boardX,
      boardY,
      boardW,
      boardH,
      cellSize,
      statusY,
      dpadBtns,
      modalRect,
      modalRestartBtn,
    };
  }

  private getPointerPos(e: PointerEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private hitTest(x: number, y: number): string | null {
    const L = this.layout;
    if (this.state.phase !== 'PLAYING') {
      if (hitRect(L.modalRestartBtn, x, y)) return 'modal_restart';
      if (hitRect(L.restartBtn, x, y)) return 'restart';
      if (hitRect(L.muteBtn, x, y)) return 'mute';
      return null;
    }
    if (hitRect(L.restartBtn, x, y)) return 'restart';
    if (hitRect(L.muteBtn, x, y)) return 'mute';
    if (hitRect(L.routeBtn, x, y)) return 'route';
    if (L.dpadBtns) {
      for (const dir of ['up', 'down', 'left', 'right'] as Direction[]) {
        if (hitRect(L.dpadBtns[dir], x, y)) return `dpad_${dir}`;
      }
    }
    return null;
  }

  private handlePointerMove = (e: PointerEvent): void => {
    const pos = this.getPointerPos(e);
    const target = this.hitTest(pos.x, pos.y);
    this.hoverTarget = target;

    const overBoard =
      this.state.phase === 'PLAYING' &&
      pos.x >= this.layout.boardX &&
      pos.x <= this.layout.boardX + this.layout.boardW &&
      pos.y >= this.layout.boardY &&
      pos.y <= this.layout.boardY + this.layout.boardH;

    this.canvas.style.cursor = target || overBoard ? 'pointer' : 'default';

    // Swipe detection while dragging across the board
    if (this.swipeStart?.active && this.state.phase === 'PLAYING') {
      const dx = pos.x - this.swipeStart.x;
      const dy = pos.y - this.swipeStart.y;
      const threshold = Math.max(22, this.layout.cellSize * 0.6);
      if (Math.hypot(dx, dy) >= threshold) {
        const dir: Direction =
          Math.abs(dx) >= Math.abs(dy)
            ? dx > 0
              ? 'right'
              : 'left'
            : dy > 0
              ? 'down'
              : 'up';
        this.move(dir);
        this.swipeStart = { x: pos.x, y: pos.y, active: true };
      }
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const pos = this.getPointerPos(e);
    const target = this.hitTest(pos.x, pos.y);
    this.pressedTarget = target;

    if (target?.startsWith('dpad_')) {
      const dir = target.slice(5) as Direction;
      this.move(dir);
      return;
    }

    if (
      !target &&
      this.state.phase === 'PLAYING' &&
      pos.x >= this.layout.boardX &&
      pos.x <= this.layout.boardX + this.layout.boardW &&
      pos.y >= this.layout.boardY &&
      pos.y <= this.layout.boardY + this.layout.boardH
    ) {
      this.swipeStart = { x: pos.x, y: pos.y, active: true };
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const pos = this.getPointerPos(e);
    const target = this.hitTest(pos.x, pos.y);
    const wasPressed = this.pressedTarget;
    const swipe = this.swipeStart;
    this.pressedTarget = null;
    this.swipeStart = null;

    if (target && target === wasPressed) {
      if (target === 'restart' || target === 'modal_restart') this.restart();
      else if (target === 'mute') this.toggleMute();
      else if (target === 'route') this.toggleRoute();
      return;
    }

    // Short tap/click on the maze moves one step in that direction relative to player
    if (
      swipe &&
      this.state.phase === 'PLAYING' &&
      Math.hypot(pos.x - swipe.x, pos.y - swipe.y) < 16
    ) {
      const col = Math.floor((pos.x - this.layout.boardX) / this.layout.cellSize);
      const row = Math.floor((pos.y - this.layout.boardY) / this.layout.cellSize);
      const dc = col - this.state.player.col;
      const dr = row - this.state.player.row;
      if (dc !== 0 || dr !== 0) {
        const dir: Direction =
          Math.abs(dc) >= Math.abs(dr)
            ? dc > 0
              ? 'right'
              : 'left'
            : dr > 0
              ? 'down'
              : 'up';
        this.move(dir);
      }
    }
  };

  private handlePointerCancel = (): void => {
    this.hoverTarget = null;
    this.pressedTarget = null;
    this.swipeStart = null;
    this.canvas.style.cursor = 'default';
  };

  public onKeyDownDirection(dir: Direction): void {
    if (!this.heldDirs.includes(dir)) {
      this.heldDirs.push(dir);
    }
    this.heldDir = dir;
    this.repeatTimer = this.initialRepeatDelay;
    this.move(dir);
  }

  public onKeyUpDirection(dir: Direction): void {
    this.heldDirs = this.heldDirs.filter((d) => d !== dir);
    this.heldDir =
      this.heldDirs.length > 0 ? this.heldDirs[this.heldDirs.length - 1] : null;
    this.repeatTimer = this.holdRepeatInterval;
  }

  public move(dir: Direction): void {
    if (this.state.phase !== 'PLAYING') return;

    const result = stepPlayer(this.maze, this.state, dir);
    this.state = result.state;

    if (!result.moved) {
      soundFX.bump();
      const nudge = 0.14;
      this.bumpOffset = {
        x: dir === 'left' ? -nudge : dir === 'right' ? nudge : 0,
        y: dir === 'up' ? -nudge : dir === 'down' ? nudge : 0,
      };
      return;
    }

    soundFX.step();

    if (result.collectedKey) {
      soundFX.collectKey();
      const px = this.cellCenterX(result.collectedKey.col);
      const py = this.cellCenterY(result.collectedKey.row);
      this.spawnBurst(px, py, PALETTE.goldLight, 14);
      this.spawnTag('+100', px, py - this.layout.cellSize * 0.25, PALETTE.goldDeep);
    }

    if (result.exitJustOpened) {
      soundFX.exitOpen();
      const ex = this.cellCenterX(this.maze.exitCell.col);
      const ey = this.cellCenterY(this.maze.exitCell.row);
      this.spawnBurst(ex, ey + this.layout.cellSize * 0.35, '#22C55E', 18);
      this.spawnTag('EXIT OPEN', ex, ey + this.layout.cellSize * 0.9, PALETTE.exitOpen);
    }

    if (this.state.phase === 'WON') {
      soundFX.win();
      this.modalAlpha = 0;
      this.spawnConfetti(42);
      this.emitState(
        `You escaped with all 3 keys in ${this.state.moves} moves! Score ${this.state.score}. Press Enter or Restart to play again.`
      );
      return;
    }

    if (this.state.phase === 'LOST') {
      soundFX.caught();
      this.modalAlpha = 0;
      if (!this.reducedMotion) this.shakeTimer = 0.24;
      const px = this.cellCenterX(this.state.player.col);
      const py = this.cellCenterY(this.state.player.row);
      this.spawnBurst(px, py, PALETTE.bot, 22);
      this.emitState(
        `Caught by the hunter! Keys ${this.state.keysCollected} of ${this.state.totalKeys}. Press Enter or Restart to try again.`
      );
      return;
    }

    const plan = this.state.botPlan;
    const goalWord = plan.targetType === 'exit' ? 'exit' : 'nearest key';
    const modeWord =
      plan.mode === 'intercept' ? 'intercepting your route' : 'chasing directly';
    this.emitState(
      `Keys ${this.state.keysCollected} of ${this.state.totalKeys}. Bot predicts ${goalWord} and is ${modeWord}.`
    );
  }

  public toggleRoute(): void {
    soundFX.toggleRoute();
    this.state = { ...this.state, showRoute: !this.state.showRoute };
    this.emitState(
      this.state.showRoute
        ? 'Predicted route overlay turned on.'
        : 'Predicted route overlay turned off.'
    );
  }

  public toggleMute(): void {
    const muted = soundFX.toggleMute();
    this.emitState(muted ? 'Sound muted.' : 'Sound enabled.');
  }

  public restart(): void {
    soundFX.restart();
    this.state = createInitialMatch(this.maze, this.state.showRoute);
    this.playerVis = { x: this.state.player.col, y: this.state.player.row };
    this.botVis = { x: this.state.bot.col, y: this.state.bot.row };
    this.exitOpenProgress = 0;
    this.bumpOffset = { x: 0, y: 0 };
    this.shakeTimer = 0;
    this.modalAlpha = 0;
    this.particles = [];
    this.tags = [];
    this.heldDir = null;
    this.heldDirs = [];
    this.emitState('New round started. Collect 3 keys and reach the exit.');
  }

  public handleConfirmKey(): boolean {
    if (this.state.phase !== 'PLAYING') {
      this.restart();
      return true;
    }
    return false;
  }

  private emitState(announcement: string): void {
    this.onStateChange?.({
      keysCollected: this.state.keysCollected,
      totalKeys: this.state.totalKeys,
      score: this.state.score,
      phase: this.state.phase,
      showRoute: this.state.showRoute,
      muted: soundFX.muted,
      announcement,
    });
  }

  private cellCenterX(col: number): number {
    return this.layout.boardX + (col + 0.5) * this.layout.cellSize;
  }

  private cellCenterY(row: number): number {
    return this.layout.boardY + (row + 0.5) * this.layout.cellSize;
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    if (this.reducedMotion) return;
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 48 + Math.random() * 115;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 20,
        size: 3 + Math.random() * 4,
        color: i % 3 === 0 ? '#FFFFFF' : color,
        life: 0,
        maxLife: 0.36 + Math.random() * 0.24,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 7,
        gravity: 170,
        shape: i % 2 === 0 ? 'circle' : 'rect',
      });
    }
  }

  private spawnConfetti(count: number): void {
    if (this.reducedMotion) return;
    const colors = [PALETTE.player, PALETTE.goldLight, PALETTE.exitOpen, PALETTE.bot];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * this.layout.w,
        y: -14 - Math.random() * 30,
        vx: (Math.random() - 0.5) * 65,
        vy: 60 + Math.random() * 90,
        size: 5 + Math.random() * 5,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 3.1 + Math.random() * 1.4,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 5,
        gravity: 34,
        shape: 'rect',
      });
    }
  }

  private spawnTag(text: string, x: number, y: number, color: string): void {
    this.tags.push({
      text,
      x,
      y,
      vy: -38,
      color,
      life: 0,
      maxLife: 0.78,
    });
  }

  private loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.update(dt);
    this.render();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    this.elapsed += dt;

    // Continuous smooth key hold repeat
    if (this.state.phase === 'PLAYING' && this.heldDir) {
      this.repeatTimer -= dt;
      if (this.repeatTimer <= 0) {
        this.repeatTimer = this.holdRepeatInterval;
        this.move(this.heldDir);
      }
    }

    // Smooth visual glide toward exact grid square
    const lerpSpeed = this.reducedMotion ? 1 : 1 - Math.exp(-22 * dt);
    this.playerVis.x += (this.state.player.col - this.playerVis.x) * lerpSpeed;
    this.playerVis.y += (this.state.player.row - this.playerVis.y) * lerpSpeed;
    this.botVis.x += (this.state.bot.col - this.botVis.x) * lerpSpeed;
    this.botVis.y += (this.state.bot.row - this.botVis.y) * lerpSpeed;

    // Wall bump elastic return
    const bumpDecay = 1 - Math.exp(-24 * dt);
    this.bumpOffset.x *= 1 - bumpDecay;
    this.bumpOffset.y *= 1 - bumpDecay;

    // Smooth exit gate bar retraction
    const targetOpen = this.state.exitOpen ? 1 : 0;
    this.exitOpenProgress += (targetOpen - this.exitOpenProgress) * (1 - Math.exp(-7.5 * dt));

    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    if (this.state.phase !== 'PLAYING') {
      this.modalAlpha = clamp01(this.modalAlpha + dt / 0.24);
      if (this.state.phase === 'WON' && !this.reducedMotion) {
        this.confettiTimer -= dt;
        if (this.confettiTimer <= 0) {
          this.confettiTimer = 0.48;
          this.spawnConfetti(3);
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
    }

    for (let i = this.tags.length - 1; i >= 0; i--) {
      const t = this.tags[i];
      t.life += dt;
      if (t.life >= t.maxLife) {
        this.tags.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= 0.94;
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const L = this.layout;

    ctx.save();
    ctx.clearRect(0, 0, L.w, L.h);

    if (this.shakeTimer > 0 && !this.reducedMotion) {
      const mag = (this.shakeTimer / 0.24) * 5;
      ctx.translate((Math.random() - 0.5) * 2 * mag, (Math.random() - 0.5) * 2 * mag);
    }

    this.drawBackground(ctx, L);
    this.drawHud(ctx, L);
    this.drawMazeBoard(ctx, L);
    if (this.state.showRoute && this.state.phase === 'PLAYING') {
      this.drawRouteOverlay(ctx, L);
    }
    this.drawEntities(ctx, L);
    this.drawStatusStrip(ctx, L);
    if (L.showDpad && L.dpadBtns) {
      this.drawDpad(ctx, L.dpadBtns);
    }
    this.drawTags(ctx);
    this.drawParticles(ctx);

    if (this.state.phase !== 'PLAYING') {
      this.drawEndModal(ctx, L);
    }

    ctx.restore();
  }

  private drawBackground(ctx: CanvasRenderingContext2D, L: Layout): void {
    const grad = ctx.createRadialGradient(
      L.w / 2,
      L.h * 0.45,
      60,
      L.w / 2,
      L.h * 0.5,
      Math.max(L.w, L.h) * 0.8
    );
    grad.addColorStop(0, '#F8F5EE');
    grad.addColorStop(1, '#E7DFCF');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, L.w, L.h);

    // Drafting dots
    const sp = L.compact ? 28 : 34;
    ctx.fillStyle = 'rgba(28, 36, 48, 0.055)';
    for (let x = sp / 2; x < L.w; x += sp) {
      for (let y = sp / 2; y < L.h; y += sp) {
        ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
      }
    }

    if (this.paperPattern) {
      ctx.fillStyle = this.paperPattern;
      ctx.fillRect(0, 0, L.w, L.h);
    }
  }

  private drawHud(ctx: CanvasRenderingContext2D, L: Layout): void {
    ctx.save();
    // Title
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 ${L.compact ? 18 : 21}px ${FONT_UI}`;
    ctx.fillText('Hunter and Prey', L.titleX, L.titleY);

    // Keys counter (always visible!)
    const keyIconSize = L.compact ? 19 : 22;
    const keyGap = L.compact ? 21 : 24;
    const firstKeyX = L.keysGroupX - keyGap * 2 - 12;
    for (let i = 0; i < this.state.totalKeys; i++) {
      drawHudKeyIcon(
        ctx,
        firstKeyX + i * keyGap,
        L.hudY,
        keyIconSize,
        i < this.state.keysCollected
      );
    }
    ctx.textAlign = 'left';
    ctx.fillStyle =
      this.state.keysCollected === this.state.totalKeys
        ? PALETTE.exitOpen
        : PALETTE.ink;
    ctx.font = `700 ${L.compact ? 13 : 14}px ${FONT_MONO}`;
    ctx.fillText(
      `${this.state.keysCollected}/${this.state.totalKeys}`,
      L.keysGroupX + 4,
      L.hudY + 0.5
    );

    // Score counter
    ctx.textAlign = L.compact ? 'right' : 'left';
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = `600 ${L.compact ? 11.5 : 12.5}px ${FONT_UI}`;
    if (L.compact) {
      ctx.fillStyle = PALETTE.ink;
      ctx.font = `700 13px ${FONT_MONO}`;
      ctx.fillText(`${this.state.score} pts`, L.scoreX, L.hudY + 0.5);
    } else {
      ctx.fillText('Score', L.scoreX, L.hudY + 0.5);
      ctx.fillStyle = PALETTE.ink;
      ctx.font = `700 15px ${FONT_MONO}`;
      ctx.fillText(String(this.state.score), L.scoreX + 42, L.hudY + 0.5);
    }

    ctx.restore();

    // Buttons
    this.drawRouteToggleButton(ctx, L.routeBtn);
    this.drawMuteButton(ctx, L.muteBtn);
    this.drawUtilityButton(ctx, L.restartBtn, 'restart', 'Restart', false);
  }

  private drawRouteToggleButton(ctx: CanvasRenderingContext2D, r: Rect): void {
    const active = this.state.showRoute;
    const hovered = this.hoverTarget === 'route';
    const pressed = this.pressedTarget === 'route';

    ctx.save();
    if (pressed) ctx.translate(0, 1);

    ctx.fillStyle = active
      ? PALETTE.ink
      : hovered
        ? PALETTE.card
        : 'rgba(252, 251, 247, 0.78)';
    ctx.strokeStyle = active
      ? PALETTE.ink
      : hovered
        ? PALETTE.hairlineStrong
        : PALETTE.hairline;
    ctx.lineWidth = 1.25;
    roundedRectPath(ctx, r.x, r.y, r.w, r.h, 9);
    ctx.fill();
    ctx.stroke();

    // Tiny route icon
    const ix = r.x + 16;
    const iy = r.y + r.h / 2;
    ctx.strokeStyle = active ? '#FCA5A5' : PALETTE.inkSoft;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([2.5, 2.5]);
    ctx.beginPath();
    ctx.moveTo(ix - 5, iy + 4);
    ctx.lineTo(ix + 5, iy - 4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = active ? '#93C5FD' : PALETTE.inkSoft;
    ctx.beginPath();
    ctx.arc(ix - 5, iy + 4, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = active ? '#F97316' : PALETTE.inkSoft;
    ctx.beginPath();
    ctx.arc(ix + 5, iy - 4, 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = active ? '#FFFFFF' : PALETTE.ink;
    ctx.font = `600 ${r.h < 35 ? 12 : 12.5}px ${FONT_UI}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(active ? 'Route on' : 'Show route', r.x + 28, r.y + r.h / 2 + 0.5);
    ctx.restore();
  }

  private drawMuteButton(ctx: CanvasRenderingContext2D, r: Rect): void {
    const hovered = this.hoverTarget === 'mute';
    const pressed = this.pressedTarget === 'mute';
    ctx.save();
    if (pressed) ctx.translate(0, 1);

    ctx.fillStyle = hovered ? PALETTE.card : 'rgba(252, 251, 247, 0.78)';
    ctx.strokeStyle = hovered ? PALETTE.hairlineStrong : PALETTE.hairline;
    ctx.lineWidth = 1.25;
    roundedRectPath(ctx, r.x, r.y, r.w, r.h, 9);
    ctx.fill();
    ctx.stroke();

    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    ctx.strokeStyle = soundFX.muted ? PALETTE.inkMuted : PALETTE.ink;
    ctx.fillStyle = soundFX.muted ? PALETTE.inkMuted : PALETTE.ink;
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 6.5, cy - 2.8);
    ctx.lineTo(cx - 3.2, cy - 2.8);
    ctx.lineTo(cx + 1, cy - 6.5);
    ctx.lineTo(cx + 1, cy + 6.5);
    ctx.lineTo(cx - 3.2, cy + 2.8);
    ctx.lineTo(cx - 6.5, cy + 2.8);
    ctx.closePath();
    ctx.fill();

    if (soundFX.muted) {
      ctx.beginPath();
      ctx.moveTo(cx + 4, cy - 3.2);
      ctx.lineTo(cx + 8, cy + 3.2);
      ctx.moveTo(cx + 8, cy - 3.2);
      ctx.lineTo(cx + 4, cy + 3.2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx + 1.5, cy, 4.4, -0.68, 0.68);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + 1.5, cy, 7.2, -0.62, 0.62);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawUtilityButton(
    ctx: CanvasRenderingContext2D,
    r: Rect,
    key: string,
    label: string,
    primary: boolean
  ): void {
    const hovered = this.hoverTarget === key;
    const pressed = this.pressedTarget === key;
    ctx.save();
    if (pressed) ctx.translate(0, 1.5);

    if (primary) {
      if (!pressed) {
        ctx.fillStyle = 'rgba(28, 36, 48, 0.18)';
        roundedRectPath(ctx, r.x, r.y + 3, r.w, r.h, 11);
        ctx.fill();
      }
      ctx.fillStyle = hovered ? '#131B26' : PALETTE.ink;
      roundedRectPath(ctx, r.x, r.y, r.w, r.h, 11);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `600 15px ${FONT_UI}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 0.5);
    } else {
      ctx.fillStyle = hovered ? PALETTE.card : 'rgba(252, 251, 247, 0.78)';
      ctx.strokeStyle = hovered ? PALETTE.hairlineStrong : PALETTE.hairline;
      ctx.lineWidth = 1.25;
      roundedRectPath(ctx, r.x, r.y, r.w, r.h, 9);
      ctx.fill();
      ctx.stroke();

      const icx = r.x + 15;
      const icy = r.y + r.h / 2;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.65;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(icx, icy, 4.8, -Math.PI * 0.75, Math.PI * 0.95);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(icx - 4.8, icy - 5.4);
      ctx.lineTo(icx - 4.1, icy - 1.9);
      ctx.lineTo(icx - 0.8, icy - 3);
      ctx.stroke();

      ctx.fillStyle = PALETTE.ink;
      ctx.font = `600 12.5px ${FONT_UI}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, r.x + 26, r.y + r.h / 2 + 0.5);
    }
    ctx.restore();
  }

  private drawMazeBoard(ctx: CanvasRenderingContext2D, L: Layout): void {
    const cs = L.cellSize;
    const lipH = Math.max(4, Math.round(cs * 0.14));
    const pulse = (Math.sin(this.elapsed * 3.2) + 1) / 2;

    // Board grounding shadow
    ctx.save();
    ctx.fillStyle = 'rgba(28, 36, 48, 0.14)';
    roundedRectPath(ctx, L.boardX - 4, L.boardY + 6, L.boardW + 8, L.boardH + 6, 12);
    ctx.fill();

    // Board outer frame backing
    ctx.fillStyle = PALETTE.wallSide;
    roundedRectPath(ctx, L.boardX - 4, L.boardY - 4, L.boardW + 8, L.boardH + 8, 11);
    ctx.fill();

    // 1. Draw floor tiles first
    for (let row = 0; row < this.maze.rows; row++) {
      for (let col = 0; col < this.maze.cols; col++) {
        if (this.maze.walls[row][col]) continue;
        const x = L.boardX + col * cs;
        const y = L.boardY + row * cs;
        if (sameCell({ col, row }, this.maze.exitCell)) {
          drawExitGate(ctx, x, y, cs, this.exitOpenProgress, pulse);
        } else {
          ctx.fillStyle = (row + col) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
          ctx.fillRect(x, y, cs, cs);
        }
      }
    }

    // Subtle floor grid intersection dots
    ctx.fillStyle = 'rgba(28, 36, 48, 0.08)';
    for (let row = 1; row < this.maze.rows; row++) {
      for (let col = 1; col < this.maze.cols; col++) {
        if (
          this.maze.walls[row][col] &&
          this.maze.walls[row - 1][col] &&
          this.maze.walls[row][col - 1] &&
          this.maze.walls[row - 1][col - 1]
        ) {
          continue;
        }
        ctx.fillRect(L.boardX + col * cs - 0.75, L.boardY + row * cs - 0.75, 1.5, 1.5);
      }
    }

    // 2. Draw extruded architectural walls
    for (let row = 0; row < this.maze.rows; row++) {
      for (let col = 0; col < this.maze.cols; col++) {
        if (!this.maze.walls[row][col]) continue;
        const x = L.boardX + col * cs;
        const y = L.boardY + row * cs;
        const southOpen =
          row + 1 < this.maze.rows && !this.maze.walls[row + 1][col];

        // Wall top face
        ctx.fillStyle = PALETTE.wallTop;
        ctx.fillRect(x, y, cs + 0.4, cs + 0.4);

        // Exposed southern bevel lip for clean 2.5D depth
        if (southOpen) {
          ctx.fillStyle = PALETTE.wallSide;
          ctx.fillRect(x, y + cs - lipH, cs + 0.4, lipH + 0.4);
        }

        // Subtle north top edge highlight if corridor above
        if (row > 0 && !this.maze.walls[row - 1][col]) {
          ctx.fillStyle = PALETTE.wallHighlight;
          ctx.fillRect(x, y, cs + 0.4, Math.max(2, cs * 0.07));
        }

        // Subtle left bevel highlight if open left
        if (col > 0 && !this.maze.walls[row][col - 1]) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
          ctx.fillRect(x, y, 2, southOpen ? cs - lipH : cs);
        }
      }
    }

    // Subtle "EXIT" label etched just above the exit gate
    const ex = this.cellCenterX(this.maze.exitCell.col);
    const ey = L.boardY - 12;
    if (ey > 12) {
      ctx.fillStyle = this.state.exitOpen ? PALETTE.exitOpen : PALETTE.inkMuted;
      ctx.font = `700 ${L.compact ? 9.5 : 10.5}px ${FONT_UI}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.state.exitOpen ? 'EXIT OPEN' : 'EXIT', ex, ey);
    }

    ctx.restore();
  }

  private drawRouteOverlay(ctx: CanvasRenderingContext2D, L: Layout): void {
    const plan = this.state.botPlan;
    const cs = L.cellSize;
    const pulse = (Math.sin(this.elapsed * 4) + 1) / 2;

    const strokeCellPath = (cells: Cell[]) => {
      if (cells.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(this.cellCenterX(cells[0].col), this.cellCenterY(cells[0].row));
      for (let i = 1; i < cells.length; i++) {
        ctx.lineTo(this.cellCenterX(cells[i].col), this.cellCenterY(cells[i].row));
      }
      ctx.stroke();
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Predicted Player Route (cobalt dotted line)
    if (plan.predictedPlayerPath.length >= 2) {
      ctx.strokeStyle = 'rgba(29, 78, 216, 0.16)';
      ctx.lineWidth = Math.max(5, cs * 0.18);
      strokeCellPath(plan.predictedPlayerPath);

      ctx.strokeStyle = 'rgba(29, 78, 216, 0.72)';
      ctx.lineWidth = Math.max(2.2, cs * 0.068);
      ctx.setLineDash([Math.max(2, cs * 0.06), Math.max(6, cs * 0.16)]);
      ctx.lineDashOffset = -this.elapsed * 18;
      strokeCellPath(plan.predictedPlayerPath);
      ctx.setLineDash([]);
    }

    // 2. Guessed Target Halo around target key or exit
    const tx = this.cellCenterX(plan.targetCell.col);
    const ty = this.cellCenterY(plan.targetCell.row);
    ctx.strokeStyle = `rgba(29, 78, 216, ${0.42 + pulse * 0.28})`;
    ctx.lineWidth = Math.max(2, cs * 0.055);
    ctx.beginPath();
    ctx.arc(tx, ty, cs * (0.37 + pulse * 0.06), 0, Math.PI * 2);
    ctx.stroke();

    // 3. Bot's Planned Intercept / Chase Path (vermilion dashed line)
    if (plan.botPath.length >= 2) {
      ctx.strokeStyle = 'rgba(194, 65, 12, 0.14)';
      ctx.lineWidth = Math.max(5, cs * 0.17);
      strokeCellPath(plan.botPath);

      ctx.strokeStyle = 'rgba(194, 65, 12, 0.85)';
      ctx.lineWidth = Math.max(2.4, cs * 0.072);
      ctx.setLineDash([Math.max(6, cs * 0.18), Math.max(5, cs * 0.13)]);
      ctx.lineDashOffset = -this.elapsed * 22;
      strokeCellPath(plan.botPath);
      ctx.setLineDash([]);
    }

    // 4. Intercept Reticle Diamond when bot found a cut-off square
    if (plan.mode === 'intercept' && plan.interceptPoint) {
      const ix = this.cellCenterX(plan.interceptPoint.col);
      const iy = this.cellCenterY(plan.interceptPoint.row);
      const rr = cs * (0.28 + pulse * 0.05);

      ctx.fillStyle = 'rgba(194, 65, 12, 0.18)';
      ctx.beginPath();
      ctx.arc(ix, iy, rr * 1.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = PALETTE.bot;
      ctx.lineWidth = Math.max(2, cs * 0.055);
      ctx.beginPath();
      ctx.moveTo(ix, iy - rr);
      ctx.lineTo(ix + rr, iy);
      ctx.lineTo(ix, iy + rr);
      ctx.lineTo(ix - rr, iy);
      ctx.closePath();
      ctx.stroke();

      // Tiny center dot
      ctx.fillStyle = PALETTE.bot;
      ctx.beginPath();
      ctx.arc(ix, iy, Math.max(2.2, cs * 0.06), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawEntities(ctx: CanvasRenderingContext2D, L: Layout): void {
    const cs = L.cellSize;
    const pulse = (Math.sin(this.elapsed * 3.6) + 1) / 2;

    // Keys
    for (let i = 0; i < this.state.remainingKeys.length; i++) {
      const k = this.state.remainingKeys[i];
      const bob = Math.sin(this.elapsed * 3.2 + i * 1.7) * Math.min(3, cs * 0.055);
      drawKey(
        ctx,
        this.cellCenterX(k.col),
        this.cellCenterY(k.row) + bob,
        cs * 0.72,
        true
      );
    }

    // Player token
    drawPlayerToken(
      ctx,
      L.boardX + (this.playerVis.x + 0.5 + this.bumpOffset.x) * cs,
      L.boardY + (this.playerVis.y + 0.5 + this.bumpOffset.y) * cs,
      cs,
      this.state.playerFacing,
      pulse
    );

    // Bot token
    drawBotToken(
      ctx,
      L.boardX + (this.botVis.x + 0.5) * cs,
      L.boardY + (this.botVis.y + 0.5) * cs,
      cs,
      this.state.botFacing,
      this.state.botMoveCredit
    );
  }

  private drawStatusStrip(ctx: CanvasRenderingContext2D, L: Layout): void {
    const cx = L.w / 2;
    const maxW = L.w - L.padX * 2;
    const plan = this.state.botPlan;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const targetLabel =
      plan.targetType === 'exit' ? 'the open exit' : 'the nearest key';
    let headline = '';
    if (plan.mode === 'intercept' && plan.interceptStepsAway !== null) {
      const stepsWord = plan.interceptStepsAway === 1 ? '1 step' : `${plan.interceptStepsAway} steps`;
      headline = `Bot predicts you’re heading to ${targetLabel} · Intercepting ${stepsWord} ahead`;
    } else {
      headline = `Bot predicts you’re heading to ${targetLabel} · Chasing directly`;
    }

    ctx.fillStyle = PALETTE.ink;
    ctx.font = `600 ${L.compact ? 12 : 13.5}px ${FONT_UI}`;
    ctx.fillText(headline, cx, L.statusY, maxW);

    // Quiet unboxed controls & legend line
    const legend = this.state.showRoute
      ? L.compact
        ? 'Blue: predicted route · Red: bot path · Swipe or tap pad'
        : 'Blue dotted: predicted route  ·  Red dashed: bot path  ·  Diamond: cut-off  ·  Arrows / WASD'
      : L.compact
        ? 'Collect 3 keys and reach the exit · Swipe or tap pad'
        : 'Collect 3 keys and reach the exit  ·  Arrows or WASD to move  ·  T to toggle route';

    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = `500 ${L.compact ? 11 : 12}px ${FONT_UI}`;
    ctx.fillText(legend, cx, L.statusY + (L.compact ? 19 : 22), maxW);

    ctx.restore();
  }

  private drawDpad(ctx: CanvasRenderingContext2D, btns: Record<Direction, Rect>): void {
    const arrows: Record<Direction, string> = {
      up: '▲',
      down: '▼',
      left: '◄',
      right: '►',
    };
    for (const dir of ['up', 'down', 'left', 'right'] as Direction[]) {
      const r = btns[dir];
      const key = `dpad_${dir}`;
      const pressed = this.pressedTarget === key;
      const hovered = this.hoverTarget === key;

      ctx.save();
      const y = r.y + (pressed ? 2 : 0);
      if (!pressed) {
        ctx.fillStyle = 'rgba(28, 36, 48, 0.1)';
        roundedRectPath(ctx, r.x, r.y + 3, r.w, r.h, 12);
        ctx.fill();
      }
      ctx.fillStyle = pressed ? '#E3ECFC' : hovered ? '#FFFFFF' : PALETTE.card;
      ctx.strokeStyle = pressed ? PALETTE.player : PALETTE.hairlineStrong;
      ctx.lineWidth = pressed ? 2 : 1.3;
      roundedRectPath(ctx, r.x, y, r.w, r.h, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pressed ? PALETTE.player : PALETTE.ink;
      ctx.font = `700 ${Math.round(r.h * 0.34)}px ${FONT_UI}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(arrows[dir], r.x + r.w / 2, y + r.h / 2 + 1);
      ctx.restore();
    }
  }

  private drawTags(ctx: CanvasRenderingContext2D): void {
    for (const t of this.tags) {
      const alpha = 1 - easeOutCubic(t.life / t.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = t.color;
      ctx.font = `800 15px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const alpha = 1 - p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.size / 2, -p.size * 0.36, p.size, p.size * 0.72);
      }
      ctx.restore();
    }
  }

  private drawEndModal(ctx: CanvasRenderingContext2D, L: Layout): void {
    const a = easeOutCubic(this.modalAlpha);
    const m = L.modalRect;
    const cx = m.x + m.w / 2;
    const won = this.state.phase === 'WON';

    ctx.save();
    ctx.fillStyle = `rgba(28, 36, 48, ${0.42 * a})`;
    ctx.fillRect(0, 0, L.w, L.h);

    ctx.globalAlpha = a;
    ctx.translate(0, (1 - a) * 14);

    ctx.fillStyle = 'rgba(28, 36, 48, 0.18)';
    roundedRectPath(ctx, m.x, m.y + 8, m.w, m.h, 20);
    ctx.fill();

    ctx.fillStyle = PALETTE.card;
    ctx.strokeStyle = won ? PALETTE.exitOpen : PALETTE.bot;
    ctx.lineWidth = 2.4;
    roundedRectPath(ctx, m.x, m.y, m.w, m.h, 20);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = won ? PALETTE.exitOpen : PALETTE.botDeep;
    ctx.font = `700 26px ${FONT_UI}`;
    ctx.fillText(won ? 'You escaped' : 'Caught by the bot', cx, m.y + 50);

    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 38px ${FONT_MONO}`;
    ctx.fillText(`${this.state.score}`, cx, m.y + 106);

    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = `600 12px ${FONT_UI}`;
    ctx.fillText('SCORE', cx, m.y + 136);

    ctx.fillStyle = PALETTE.inkSoft;
    ctx.font = `500 13.5px ${FONT_UI}`;
    ctx.fillText(
      won
        ? `All ${this.state.totalKeys} keys collected in ${this.state.moves} moves.`
        : `Keys ${this.state.keysCollected}/${this.state.totalKeys} · Try faking toward another key.`,
      cx,
      m.y + 166,
      m.w - 36
    );

    this.drawUtilityButton(ctx, L.modalRestartBtn, 'modal_restart', 'Restart', true);
    ctx.restore();
  }
}
