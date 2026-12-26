import { connect } from 'node:net';
import { writeFile } from 'node:fs/promises';

export type PrintTarget =
  | { host: string; port?: number; timeoutMs?: number }
  | { path: string }
  | 'stdout';

/**
 * Sends finished ESC/POS bytes to a printer: over the network (port 9100 is the
 * usual raw printing port), to a device or spooler path, or to stdout.
 */
export async function printBytes(bytes: Uint8Array, target: PrintTarget): Promise<void> {
  if (target === 'stdout') {
    process.stdout.write(Buffer.from(bytes));
    return;
  }
  if ('path' in target) {
    await writeFile(target.path, Buffer.from(bytes));
    return;
  }
  const port = target.port ?? 9100;
  const timeoutMs = target.timeoutMs ?? 10000;
  await new Promise<void>((resolve, reject) => {
    const socket = connect({ host: target.host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`Timed out connecting to printer at ${target.host}:${port}`));
    }, timeoutMs);
    socket.on('connect', () => {
      socket.write(Buffer.from(bytes), (err) => {
        if (err) {
          clearTimeout(timer);
          socket.destroy();
          reject(err);
          return;
        }
        socket.end(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    });
    socket.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}
