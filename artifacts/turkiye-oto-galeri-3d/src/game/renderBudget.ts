export type RenderQuality = 'low' | 'medium' | 'high';

export const MAX_RENDER_PIXELS: Record<RenderQuality, number> = {
  low: 650_000,
  medium: 1_200_000,
  high: 2_100_000,
};

export function effectiveRenderPixelRatio(
  width: number,
  height: number,
  devicePixelRatio: number,
  presetPixelRatio: number,
  maxRenderPixels: number,
) {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const deviceRatio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const presetRatio = Number.isFinite(presetPixelRatio) && presetPixelRatio > 0 ? presetPixelRatio : 1;
  const pixelBudgetRatio = Math.sqrt(Math.max(1, maxRenderPixels) / (safeWidth * safeHeight));
  return Math.min(deviceRatio, presetRatio, pixelBudgetRatio);
}

export type GovernorDecision = { scale: number; throttleShadows: boolean; averageMs: number };

/**
 * Watches real frame times in ~1.5 s windows and returns a new render scale only
 * when it changes. Slow windows (below ~40 fps) step resolution down; several
 * fast windows (above ~55 fps) step it back up. Long gaps (tab hidden, GC pause
 * while loading) are ignored so one hitch does not permanently blur the game.
 */
export function createFrameRateGovernor(options: { min?: number; slowMs?: number; fastMs?: number; windowMs?: number } = {}) {
  const min = options.min ?? 0.55;
  const slowMs = options.slowMs ?? 25;
  const fastMs = options.fastMs ?? 18;
  const windowMs = options.windowMs ?? 1500;
  let scale = 1;
  let throttleShadows = false;
  let windowStart = -1;
  let total = 0;
  let count = 0;
  let fastWindows = 0;
  let slowWindows = 0;
  // Each upgrade that is followed by a slow window makes the next upgrade wait longer,
  // so the resolution does not keep bouncing (each change reallocates the canvas).
  let upgradePatience = 4;
  let justUpgraded = false;
  return {
    sample(frameMs: number, now: number): GovernorDecision | null {
      if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250) return null;
      if (windowStart < 0) windowStart = now;
      total += frameMs;
      count += 1;
      if (now - windowStart < windowMs || count < 20) return null;
      const averageMs = total / count;
      windowStart = now;
      total = 0;
      count = 0;
      const previousScale = scale;
      const previousShadows = throttleShadows;
      if (averageMs > slowMs) {
        fastWindows = 0;
        slowWindows += 1;
        if (justUpgraded) upgradePatience = Math.min(40, upgradePatience * 2);
        justUpgraded = false;
        if (scale > min) scale = Math.max(min, Math.round(scale * 0.85 * 100) / 100);
        else if (slowWindows >= 2) throttleShadows = true;
      } else if (averageMs < fastMs) {
        slowWindows = 0;
        fastWindows += 1;
        if (fastWindows >= upgradePatience && (scale < 1 || throttleShadows)) {
          fastWindows = 0;
          justUpgraded = true;
          if (throttleShadows) throttleShadows = false;
          else scale = Math.min(1, Math.round(scale * 1.1 * 100) / 100);
        }
      } else {
        slowWindows = 0;
        fastWindows = 0;
        justUpgraded = false;
      }
      return scale !== previousScale || throttleShadows !== previousShadows
        ? { scale, throttleShadows, averageMs }
        : null;
    },
  };
}
