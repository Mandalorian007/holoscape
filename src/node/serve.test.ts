import { createServer, type ServerResponse } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { expect, onTestFinished, test } from 'vitest';
import { tell } from './serve.ts';

test('a visitor that stops reading is cut off, and the others hear everything', async () => {
  const visitors: ServerResponse[] = [];
  const server = createServer((_, response) => visitors.push(response.writeHead(200)));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  onTestFinished(() => void server.close());
  const visit = async () => {
    const socket = connect((server.address() as AddressInfo).port, '127.0.0.1');
    onTestFinished(() => void socket.destroy());
    socket.on('error', () => {});
    const before = visitors.length;
    socket.write('GET / HTTP/1.1\r\nhost: x\r\n\r\n');
    while (visitors.length === before) await new Promise((done) => setTimeout(done, 5));
    return { socket, response: visitors.at(-1)! };
  };
  const stuck = await visit(); // Never reads.
  const awake = await visit();
  let heard = 0;
  awake.socket.on('data', (data) => (heard += data.length));

  const megabyte = 'x'.repeat(2 ** 20);
  let most = 0;
  for (let i = 0; i < 64; i++) {
    tell(visitors, 'live', megabyte);
    most = Math.max(most, stuck.response.writableLength);
    while (awake.response.writableLength) await new Promise((done) => setTimeout(done, 1));
  }
  expect([stuck.response.destroyed, awake.response.destroyed]).toEqual([true, false]);
  expect(most).toBeLessThan(2 ** 25 + 2 ** 21);
  while (heard < 64 * 2 ** 20) await new Promise((done) => setTimeout(done, 5));
}, 20_000);
