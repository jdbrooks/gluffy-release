// A raster surface alone can use 256 MB at this limit. Decoding and encoding
// need additional memory, so browsers may still refuse large valid exports.
export const MAX_RASTER_DIMENSION = 16384;
export const MAX_RASTER_PIXELS = 64000000;

function rasterFits({width,height}) {
  return Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0 &&
    width <= MAX_RASTER_DIMENSION && height <= MAX_RASTER_DIMENSION && width * height <= MAX_RASTER_PIXELS;
}

/** Resolve output pixels before allocating a canvas or decoding an SVG image. */
export function exportDimensions(bounds, scale = 1, format = 'svg') {
  if (!['svg','png','jpg'].includes(format)) throw new Error('Choose SVG, PNG or JPG for export.');
  const {width,height} = bounds;
  if (![width,height].every(value=>Number.isFinite(value) && value > 0)) throw new Error('The export area must have finite, positive dimensions.');
  const size = factor => ({width:Math.max(1,Math.ceil(width * factor)),height:Math.max(1,Math.ceil(height * factor))});
  if (scale === 'fit') {
    if (format === 'svg') throw new Error('Fit to Max Size is available for PNG and JPG. SVG can scale without a raster limit.');
    // Use division before multiplication to avoid overflowing for large areas.
    let low = 0, high = Math.min(MAX_RASTER_DIMENSION / width, MAX_RASTER_DIMENSION / height,
      Math.sqrt(MAX_RASTER_PIXELS) / Math.sqrt(width) / Math.sqrt(height));
    if (!Number.isFinite(high) || high <= 0) throw new Error('The export area cannot be fitted to a safe image size.');
    // Integer rounding can put an otherwise valid scale a pixel over the budget.
    // Search the actual rounded dimensions instead of silently exceeding it.
    for (let i = 0; i < 80; i++) {
      const middle = low + (high - low) / 2;
      if (rasterFits(size(middle))) low = middle; else high = middle;
    }
    if (rasterFits(size(high))) low = high;
    return {...size(low),scale:low};
  }
  if (![1,2,3,4].includes(Number(scale))) throw new Error('Choose a supported export scale.');
  const factor = Number(scale), result = size(factor);
  if (!Number.isSafeInteger(result.width) || !Number.isSafeInteger(result.height)) throw new Error('The export dimensions are too large. Choose a smaller area.');
  if (format !== 'svg' && !rasterFits(result)) throw new Error('This raster export is too large. Choose Fit to Max Size, a smaller area or SVG.');
  return {...result,scale:factor};
}
