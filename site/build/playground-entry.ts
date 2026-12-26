import { Receipt } from '../../packages/escpos/src/receipt.js';
import { renderBytes } from '../../packages/escpos/src/preview.js';
import { prepare, measureText } from '../../packages/escpos/src/render/text.js';
import { shapeArabic } from '../../packages/escpos/src/arabic/shape.js';
import { reorderVisual, guessBaseDirection } from '../../packages/escpos/src/arabic/bidi.js';

// The playground runs the real library in the browser: the same Receipt builder,
// the same ESC/POS encoder, the same preview renderer that decodes the bytes.
// Only the Node-only pieces (PNG encoding, sockets, file writes) are stubbed.
export { Receipt, renderBytes, prepare, measureText, shapeArabic, reorderVisual, guessBaseDirection };
