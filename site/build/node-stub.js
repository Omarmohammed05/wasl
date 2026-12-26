// Browser stand-in for the Node-only modules the library imports.
// Nothing here is reachable from the playground: the page never calls
// preview() (it paints the bitmap on a canvas), print() or the CLI.
export const deflateSync = () => {
  throw new Error('PNG encoding is Node-only; the playground paints the bitmap on a canvas instead');
};
export const connect = () => {
  throw new Error('Printing needs Node: this is the browser');
};
export const writeFile = async () => {
  throw new Error('Writing files needs Node: this is the browser');
};
export const readFileSync = () => {
  throw new Error('Reading files needs Node: this is the browser');
};
export const realpathSync = (p) => p;
export const pathToFileURL = (p) => new URL(`file://${p}`);
