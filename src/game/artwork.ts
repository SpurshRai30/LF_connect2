import type { Direction } from './types';

export const PALETTE = {
  bg: '#F3EFE6',
  bgDeep: '#E7DFCF',
  card: '#FCFBF7',
  floorA: '#FAF8F2',
  floorB: '#F2EDE2',
  wallTop: '#334155',
  wallHighlight: '#475569',
  wallSide: '#1E293B',
  ink: '#1C2430',
  inkSoft: '#4E5866',
  inkMuted: '#7B8492',
  hairline: 'rgba(28, 36, 48, 0.14)',
  hairlineStrong: 'rgba(28, 36, 48, 0.26)',
  player: '#1D4ED8',
  playerDeep: '#1E3A8A',
  playerSoft: 'rgba(29, 78, 216, 0.14)',
  bot: '#C2410C',
  botDeep: '#9A3412',
  botSoft: 'rgba(194, 65, 12, 0.14)',
  gold: '#D4941C',
  goldLight: '#F4C95D',
  goldDeep: '#8A5A0A',
  exitOpen: '#15803D',
  exitGlow: 'rgba(22, 163, 74, 0.24)',
} as const;

export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function createPaperPattern(
  ctx: CanvasRenderingContext2D
): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;

  let seed = 48271;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 620; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    const alpha = 0.015 + rand() * 0.022;
    tctx.fillStyle =
      rand() > 0.45
        ? `rgba(28,36,48,${alpha})`
        : `rgba(255,255,255,${alpha * 1.4})`;
    const sz = rand() > 0.8 ? 1.5 : 1;
    tctx.fillRect(x, y, sz, sz);
  }
  return ctx.createPattern(tile, 'repeat');
}

function directionAngle(dir: Direction): number {
  switch (dir) {
    case 'right':
      return 0;
    case 'down':
      return Math.PI / 2;
    case 'left':
      return Math.PI;
    case 'up':
      return -Math.PI / 2;
  }
}

/** Draws a gleaming brass skeleton key centered at (cx, cy). */
export function drawKey(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  glow = true
): void {
  const s = size / 40;
  ctx.save();
  ctx.translate(cx, cy);

  if (glow) {
    const g = ctx.createRadialGradient(0, 0, size * 0.08, 0, 0, size * 0.56);
    g.addColorStop(0, 'rgba(244, 201, 93, 0.42)');
    g.addColorStop(1, 'rgba(244, 201, 93, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.56, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.scale(s, s);
  ctx.rotate(-0.55);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft shadow
  ctx.save();
  ctx.translate(0, 2.2);
  ctx.strokeStyle = 'rgba(28, 36, 48, 0.2)';
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.arc(-8, 0, 6.2, 0, Math.PI * 2);
  ctx.moveTo(-2, 0);
  ctx.lineTo(13, 0);
  ctx.moveTo(7, 0);
  ctx.lineTo(7, 5);
  ctx.moveTo(11.5, 0);
  ctx.lineTo(11.5, 4);
  ctx.stroke();
  ctx.restore();

  // Dark outline pass
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 6.2;
  ctx.beginPath();
  ctx.arc(-8, 0, 6.2, 0, Math.PI * 2);
  ctx.moveTo(-1.8, 0);
  ctx.lineTo(13, 0);
  ctx.moveTo(7.2, 0);
  ctx.lineTo(7.2, 5.2);
  ctx.moveTo(11.8, 0);
  ctx.lineTo(11.8, 4.2);
  ctx.stroke();

  // Brass fill pass
  ctx.strokeStyle = PALETTE.goldLight;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(-8, 0, 6.2, 0, Math.PI * 2);
  ctx.moveTo(-1.8, 0);
  ctx.lineTo(13, 0);
  ctx.moveTo(7.2, 0);
  ctx.lineTo(7.2, 5.2);
  ctx.moveTo(11.8, 0);
  ctx.lineTo(11.8, 4.2);
  ctx.stroke();

  // Warm rim highlight on key bow
  ctx.strokeStyle = '#FFF6D6';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(-8, 0, 6.2, Math.PI * 1.05, Math.PI * 1.75);
  ctx.stroke();

  ctx.restore();
}

/** Draws a tiny key slot icon for the HUD (filled brass or muted outline). */
export function drawHudKeyIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  collected: boolean
): void {
  if (collected) {
    drawKey(ctx, cx, cy, size, false);
    return;
  }
  const s = size / 40;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.rotate(-0.55);
  ctx.strokeStyle = 'rgba(28, 36, 48, 0.24)';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(-8, 0, 6.2, 0, Math.PI * 2);
  ctx.moveTo(-1.8, 0);
  ctx.lineTo(13, 0);
  ctx.moveTo(7.2, 0);
  ctx.lineTo(7.2, 5);
  ctx.moveTo(11.8, 0);
  ctx.lineTo(11.8, 4);
  ctx.stroke();
  ctx.restore();
}

/** Draws the Player ("Prey") cobalt pawn token with directional chevron. */
export function drawPlayerToken(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  facing: Direction,
  pulse: number
): void {
  const r = cellSize * 0.34;
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle ambient halo
  ctx.fillStyle = `rgba(29, 78, 216, ${0.12 + pulse * 0.06})`;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.26, 0, Math.PI * 2);
  ctx.fill();

  // Contact shadow
  ctx.fillStyle = 'rgba(28, 36, 48, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.32, r * 0.94, r * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();

  // Enamel circle body
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  grad.addColorStop(0, '#3B82F6');
  grad.addColorStop(0.65, PALETTE.player);
  grad.addColorStop(1, PALETTE.playerDeep);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Crisp ink rim
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = Math.max(1.8, cellSize * 0.045);
  ctx.stroke();

  // White directional chevron inside token
  ctx.rotate(directionAngle(facing));
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(2, cellSize * 0.065);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.22, -r * 0.34);
  ctx.lineTo(r * 0.34, 0);
  ctx.lineTo(-r * 0.22, r * 0.34);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws the Hunter Bot faceted sentinel token with visor tracking `facing`
 * and a subtle circular step-charge ring showing its slower fractional pace.
 */
export function drawBotToken(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  facing: Direction,
  moveCredit: number
): void {
  const r = cellSize * 0.35;
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle step-charge ring showing the bot's slower pace filling up toward 1.0
  const ringR = r * 1.24;
  ctx.strokeStyle = 'rgba(194, 65, 12, 0.18)';
  ctx.lineWidth = Math.max(2, cellSize * 0.055);
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, Math.PI * 2);
  ctx.stroke();

  const charge = Math.max(0, Math.min(1, moveCredit));
  if (charge > 0.02) {
    ctx.strokeStyle = PALETTE.bot;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * charge);
    ctx.stroke();
  }

  // Contact shadow
  ctx.fillStyle = 'rgba(28, 36, 48, 0.24)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.3, r * 0.96, r * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Distinctive rounded diamond / octagonal sentinel shape (non-hue differentiation)
  ctx.save();
  ctx.rotate(directionAngle(facing));
  const half = r * 0.96;
  const corner = r * 0.3;

  const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.08, 0, 0, r * 1.1);
  grad.addColorStop(0, '#EA580C');
  grad.addColorStop(0.68, PALETTE.bot);
  grad.addColorStop(1, PALETTE.botDeep);
  ctx.fillStyle = grad;

  // Slightly pointed front nose facing direction
  ctx.beginPath();
  ctx.moveTo(half * 1.16, 0);
  ctx.lineTo(half * 0.36, -half * 0.88);
  ctx.lineTo(-half * 0.78, -half * 0.78);
  ctx.quadraticCurveTo(-half * 0.98, 0, -half * 0.78, half * 0.78);
  ctx.lineTo(half * 0.36, half * 0.88);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = Math.max(1.8, cellSize * 0.045);
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Crisp glowing brass visor slit
  ctx.fillStyle = '#FFF7ED';
  roundedRectPath(ctx, corner * 0.2, -r * 0.3, r * 0.34, r * 0.6, r * 0.14);
  ctx.fill();

  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.arc(r * 0.27, 0, Math.max(1.6, r * 0.13), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/** Draws the exit archway tile at (x, y) with animated sliding bars. */
export function drawExitGate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  openProgress: number,
  pulse: number
): void {
  ctx.save();

  // Warm recessed stone doorway floor
  ctx.fillStyle = openProgress > 0.2 ? '#DCFCE7' : '#EAE4D8';
  ctx.fillRect(x, y, size, size);

  if (openProgress > 0.05) {
    // Open sunlit emerald glow spilling downward
    const glow = ctx.createRadialGradient(
      x + size / 2,
      y + size * 0.45,
      size * 0.08,
      x + size / 2,
      y + size * 0.55,
      size * (0.72 + pulse * 0.14)
    );
    glow.addColorStop(0, 'rgba(34, 197, 94, 0.52)');
    glow.addColorStop(1, 'rgba(34, 197, 94, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - size * 0.2, y - size * 0.1, size * 1.4, size * 1.45);

    // Upward escape chevron
    ctx.strokeStyle = PALETTE.exitOpen;
    ctx.lineWidth = Math.max(2, size * 0.068);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = openProgress;
    const cx = x + size / 2;
    const cy = y + size * 0.54 - pulse * (size * 0.045);
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.2, cy + size * 0.08);
    ctx.lineTo(cx, cy - size * 0.14);
    ctx.lineTo(cx + size * 0.2, cy + size * 0.08);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Sliding twin brass/slate bars
  const closedFrac = 1 - openProgress;
  if (closedFrac > 0.02) {
    const barW = Math.max(3, size * 0.085);
    const leftOffset = openProgress * (size * 0.36);
    const topY = y + size * 0.1;
    const barH = size * 0.8;

    ctx.fillStyle = PALETTE.wallSide;
    ctx.fillRect(x + size * 0.18 - leftOffset, topY, barW, barH);
    ctx.fillRect(x + size * 0.45 - leftOffset, topY, barW, barH);
    ctx.fillRect(x + size * 0.72 + leftOffset, topY, barW, barH);

    // Horizontal cross-rail
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(
      x + size * 0.08,
      y + size * 0.44,
      size * 0.38 * closedFrac,
      Math.max(3, size * 0.08)
    );
    ctx.fillRect(
      x + size * 0.92 - size * 0.38 * closedFrac,
      y + size * 0.44,
      size * 0.38 * closedFrac,
      Math.max(3, size * 0.08)
    );

    // Center padlock dot when fully closed
    if (openProgress < 0.25) {
      ctx.globalAlpha = 1 - openProgress * 4;
      const cx = x + size / 2;
      const cy = y + size * 0.48;
      ctx.fillStyle = PALETTE.goldDeep;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(4, size * 0.11), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = PALETTE.goldLight;
      ctx.lineWidth = Math.max(1.2, size * 0.032);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // Archway stone frame border
  ctx.strokeStyle = openProgress > 0.35 ? PALETTE.exitOpen : PALETTE.wallSide;
  ctx.lineWidth = Math.max(2, size * 0.06);
  ctx.beginPath();
  ctx.moveTo(x + 1, y + size);
  ctx.lineTo(x + 1, y + 2);
  ctx.lineTo(x + size - 1, y + 2);
  ctx.lineTo(x + size - 1, y + size);
  ctx.stroke();

  ctx.restore();
}
