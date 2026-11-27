import { SELF } from 'cloudflare:test';
import { expect, it } from 'vitest';

it('download route refuses odd names and missing files', async () => {
  expect((await SELF.fetch('https://api.test/download/../secret.apk')).status).toBe(404);
  expect((await SELF.fetch('https://api.test/download/gohar-ai.apk')).status).toBe(404);
});
