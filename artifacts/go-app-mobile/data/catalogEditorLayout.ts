/** One measured grid for every sector; labels never determine tile dimensions. */
export function catalogEditorGrid(availableWidth: number, fontScale = 1) {
  const width = Math.max(0, availableWidth), gap = 10;
  const scale = Number.isFinite(fontScale) ? Math.max(1, fontScale) : 1;
  const minimum = 136 + Math.max(0, scale - 1) * 70;
  const columns = Math.max(1, Math.floor((width + gap) / (minimum + gap)));
  const cardWidth = Math.max(0, (width - gap * (columns - 1)) / columns);
  const imageHeight = Math.round(Math.min(140, Math.max(76, cardWidth * 0.62)));
  const nameHeight = Math.ceil(19 * scale * 2), priceHeight = Math.ceil(20 * scale);
  return { columns, cardWidth, imageHeight, nameHeight, priceHeight, gap,
    cardHeight: imageHeight + nameHeight + priceHeight + 28 };
}
