/**
 * Read hook stdin. A pipe that already closed still yields what Node buffered.
 * After `timeoutMs` the hook continues with whatever arrived, so it cannot wait forever.
 */
export function readStdin(timeoutMs = 2000): Promise<string> {
  const stdin = process.stdin;
  if (stdin.isTTY) return Promise.resolve('');
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let settled = false;
    const take = (): void => {
      let chunk = stdin.read() as Buffer | string | null;
      while (chunk !== null) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
        chunk = stdin.read() as Buffer | string | null;
      }
    };
    const finish = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      take();
      stdin.off('readable', take);
      stdin.off('end', finish);
      stdin.off('error', finish);
      resolve(Buffer.concat(chunks).toString('utf8'));
    };
    const timer = setTimeout(() => {
      stdin.destroy();
      finish();
    }, timeoutMs);
    stdin.on('readable', take);
    stdin.on('end', finish);
    stdin.on('error', finish);
    if (stdin.readableEnded) finish();
  });
}
