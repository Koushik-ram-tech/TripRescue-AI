import { it, expect } from 'vitest';
import { readLimited } from '../src/server/http';
it('limits streamed requests without relying on Content-Length', async () => {
  const req = new Request('https://example.invalid', { method: 'POST', body: '1234567890' });
  await expect(readLimited(req, 5)).rejects.toMatchObject({ code: 'BODY_TOO_LARGE', status: 413 });
});
it('accepts a small body intact', async () => {
  expect(
    new TextDecoder().decode(
      await readLimited(
        new Request('https://example.invalid', { method: 'POST', body: 'hello' }),
        10,
      ),
    ),
  ).toBe('hello');
});
