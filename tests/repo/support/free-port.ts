import net from 'node:net';

/**
 * Returns a TCP port that is free on 127.0.0.1 right now, so a check can start a server
 * without clashing with anything a developer has running.
 */
export async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        server.close();
        reject(new Error('Could not read the port of a temporary server.'));
        return;
      }
      server.close(() => {
        resolve(address.port);
      });
    });
  });
}
