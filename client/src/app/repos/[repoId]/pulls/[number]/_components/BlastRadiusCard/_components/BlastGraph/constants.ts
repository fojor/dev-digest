export const MAX_GRAPH_NODES_PER_COLUMN = 12;
export const MAX_LABEL_CHARS = 16;
export const ROW_PITCH = 40;
export const NODE_HEIGHT = 26;
export const PAD_Y = 14;
export const PAD_X = 10;
/** Left edge and width of the three columns: symbols → callers → endpoints. */
export const COLUMNS = {
  symbol: { x: 70, w: 100 },
  caller: { x: 290, w: 130 },
  endpoint: { x: 500, w: 150 },
} as const;
