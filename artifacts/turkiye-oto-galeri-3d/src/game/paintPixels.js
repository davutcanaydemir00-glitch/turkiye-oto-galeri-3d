export function isNearUniformRgba(pixels, width, height, tolerance = 2) {
  if (
    !pixels
    || !Number.isInteger(width)
    || !Number.isInteger(height)
    || width < 1
    || height < 1
    || pixels.length < width * height * 4
  ) return false;

  const red = pixels[0];
  const green = pixels[1];
  const blue = pixels[2];
  const alpha = pixels[3];
  for (let index = 4; index < width * height * 4; index += 4) {
    if (
      Math.abs(pixels[index] - red) > tolerance
      || Math.abs(pixels[index + 1] - green) > tolerance
      || Math.abs(pixels[index + 2] - blue) > tolerance
      || pixels[index + 3] !== alpha
    ) return false;
  }
  return true;
}
