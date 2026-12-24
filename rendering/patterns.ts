import type { MaterialDefinition } from '../world';

type Context = CanvasRenderingContext2D;
type Pattern = NonNullable<MaterialDefinition['pattern']>;

interface PatternStyle {
  /** Metres covered by one repeat, or null to stretch over each face. */
  readonly tile: number | null;
  readonly resolution: number;
  paint(context: Context, size: number, material: MaterialDefinition): void;
}

/** Small repeatable generator so surfaces look the same on every load. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Soft mottling. Blots are drawn wrapped so the texture tiles without seams. */
function mottle(context: Context, size: number, strength: number): void {
  const random = createRandom(7);
  for (let i = 0; i < 70; i++) {
    const x = random() * size;
    const y = random() * size;
    const radius = size * (0.05 + random() * 0.17);
    const tone = random() > 0.5 ? '255,255,255' : '0,0,0';
    for (const cx of [x - size, x, x + size]) {
      for (const cy of [y - size, y, y + size]) {
        const visible =
          cx + radius > 0 && cx - radius < size && cy + radius > 0 && cy - radius < size;
        if (!visible) continue;
        const blot = context.createRadialGradient(cx, cy, 0, cx, cy, radius);
        blot.addColorStop(0, `rgba(${tone},${strength})`);
        blot.addColorStop(1, `rgba(${tone},0)`);
        context.fillStyle = blot;
        context.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      }
    }
  }
}

function fill(context: Context, size: number, color: string): void {
  context.fillStyle = color;
  context.fillRect(0, 0, size, size);
}

export const PATTERNS: Record<Pattern, PatternStyle> = {
  plain: {
    tile: 4,
    resolution: 512,
    paint(context, size, { color }) {
      fill(context, size, color);
      mottle(context, size, 0.035);
    },
  },
  grid: {
    tile: 4,
    resolution: 1024,
    paint(context, size, { color, accent = '#000000' }) {
      fill(context, size, color);
      mottle(context, size, 0.045);
      const metre = size / 4;
      context.strokeStyle = accent;
      for (let i = 0; i < 4; i++) {
        // The 4 m line is heavier, which makes distances readable at a glance.
        context.globalAlpha = i === 0 ? 0.55 : 0.26;
        context.lineWidth = i === 0 ? 5 : 2.5;
        const at = i * metre;
        context.beginPath();
        for (const p of i === 0 ? [0, size] : [at]) {
          context.moveTo(p, 0);
          context.lineTo(p, size);
          context.moveTo(0, p);
          context.lineTo(size, p);
        }
        context.stroke();
      }
      context.globalAlpha = 0.3;
      context.lineWidth = 2.5;
      const tick = metre * 0.06;
      context.beginPath();
      for (let x = 0.5; x < 4; x++) {
        for (let y = 0.5; y < 4; y++) {
          context.moveTo(x * metre - tick, y * metre);
          context.lineTo(x * metre + tick, y * metre);
          context.moveTo(x * metre, y * metre - tick);
          context.lineTo(x * metre, y * metre + tick);
        }
      }
      context.stroke();
      context.globalAlpha = 1;
    },
  },
  hazard: {
    tile: 1,
    resolution: 256,
    paint(context, size, { color, accent = '#1a1a1a' }) {
      fill(context, size, color);
      context.fillStyle = accent;
      const band = size / 4;
      for (let x = -size; x < size * 2; x += band * 2) {
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x + band, 0);
        context.lineTo(x + band + size, size);
        context.lineTo(x + size, size);
        context.fill();
      }
    },
  },
  solid: {
    tile: 1,
    resolution: 8,
    paint: (context, size, { color }) => fill(context, size, color),
  },
  wood: {
    tile: 2,
    resolution: 512,
    paint(context, size, { color, accent = '#5a3a1e' }) {
      const random = createRandom(23);
      const planks = 4;
      const height = size / planks;
      for (let i = 0; i < planks; i++) {
        context.save();
        context.beginPath();
        context.rect(0, i * height, size, height);
        context.clip();
        context.fillStyle = color;
        context.fillRect(0, i * height, size, height);
        context.fillStyle = random() > 0.5 ? `rgba(255,240,215,${random() * 0.12})` : `rgba(0,0,0,${random() * 0.16})`;
        context.fillRect(0, i * height, size, height);
        context.strokeStyle = accent;
        for (let line = 0; line < 26; line++) {
          const y = i * height + random() * height;
          const bend = (random() - 0.5) * 10;
          context.globalAlpha = 0.08 + random() * 0.22;
          context.lineWidth = 0.6 + random() * 1.6;
          context.beginPath();
          context.moveTo(0, y);
          // Starts and ends at the same height, so that the plank repeats without a seam.
          context.bezierCurveTo(size * 0.3, y + bend, size * 0.7, y - bend, size, y);
          context.stroke();
        }
        context.globalAlpha = 0.75;
        context.fillStyle = '#1c120a';
        context.fillRect(0, (i + 1) * height - 2, size, 2.5);
        context.globalAlpha = 1;
        context.restore();
      }
    },
  },
  fiducial: {
    tile: null,
    resolution: 512,
    paint(context, size, { color, accent = '#1a1a1a' }) {
      fill(context, size, color);
      const center = size / 2;
      const radius = size * 0.4;
      context.fillStyle = accent;
      for (const start of [0, Math.PI]) {
        context.beginPath();
        context.moveTo(center, center);
        context.arc(center, center, radius, start, start + Math.PI / 2);
        context.fill();
      }
      context.strokeStyle = accent;
      context.lineWidth = size * 0.025;
      context.beginPath();
      context.arc(center, center, radius, 0, Math.PI * 2);
      context.stroke();
    },
  },
};
