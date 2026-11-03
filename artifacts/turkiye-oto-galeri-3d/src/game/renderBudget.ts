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
