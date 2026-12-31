import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';

const source = readFileSync('public/sw.js', 'utf8');
type Stored = Map<string, Map<string, string>>;
type Handler = (event: {
  waitUntil: (work: Promise<unknown>) => void;
  respondWith: (response: Promise<Response>) => void;
  request?: { method: string; mode: string; url: string };
}) => void;

const key = (request: string | { url: string }) =>
  new URL(
    typeof request === 'string' ? request : request.url,
    'https://a.test/',
  ).href;

// Runs the worker of one deploy against caches shared between deploys.
function deploy(
  stored: Stored,
  version: string,
  files: string[],
  server: Map<string, string>,
) {
  const handlers = new Map<string, Handler>();
  const requested: string[] = [];
  const open = (name: string) => {
    const entries = stored.get(name) ?? new Map<string, string>();
    stored.set(name, entries);
    return {
      put: async (request: string, response: Response) =>
        void entries.set(key(request), await response.text()),
      match: async (request: string) => {
        const body = entries.get(key(request));
        return body === undefined ? undefined : new Response(body);
      },
    };
  };
  const caches = {
    open: async (name: string) => open(name),
    keys: async () => [...stored.keys()],
    delete: async (name: string) => stored.delete(name),
    match: async (request: string) => {
      for (const name of stored.keys()) {
        const found = await open(name).match(request);
        if (found) return found;
      }
      return undefined;
    },
  };
  runInNewContext(
    source
      .replace("const VERSION = 'dev';", `const VERSION = '${version}';`)
      .replace(
        "const FILES = ['./'];",
        `const FILES = ${JSON.stringify(files)};`,
      ),
    {
      URL,
      Response,
      caches,
      fetch: async (request: string | { url: string }) => {
        requested.push(key(request));
        const body = server.get(key(request));
        if (!server.size) throw new TypeError('offline');
        return new Response(body ?? '', {
          status: body === undefined ? 404 : 200,
        });
      },
      self: {
        location: { origin: 'https://a.test' },
        clients: { claim: async () => undefined },
        skipWaiting: async () => undefined,
        addEventListener: (type: string, handler: Handler) =>
          handlers.set(type, handler),
      },
    },
  );
  const run = async (type: string) => {
    const work: Promise<unknown>[] = [];
    handlers.get(type)!({
      waitUntil: (promise) => void work.push(promise),
      respondWith: () => undefined,
    });
    await Promise.all(work);
  };
  return {
    requested,
    install: async () => {
      await run('install');
      await run('activate');
    },
    get: async (path: string, mode = 'no-cors') => {
      let response: Promise<Response> | undefined;
      handlers.get('fetch')!({
        request: { method: 'GET', mode, url: key(path) },
        waitUntil: () => undefined,
        respondWith: (value) => void (response = value),
      });
      return (await response!).text();
    },
  };
}
const site = (files: Record<string, string>) =>
  new Map(Object.entries(files).map(([path, body]) => [key(path), body]));

it('works offline after one visit and keeps one previous version for open tabs', async () => {
  const stored: Stored = new Map([['other-app', new Map()]]);
  const server = site({
    './': 'page 1',
    './assets/a.js': 'a',
    './assets/b1.js': 'b1',
  });
  const first = deploy(
    stored,
    '1',
    ['./', './assets/a.js', './assets/b1.js'],
    server,
  );
  await first.install();
  server.clear();
  expect(await first.get('./?mau=nha', 'navigate')).toBe('page 1');
  expect(await first.get('./assets/b1.js')).toBe('b1');

  for (const [path, body] of site({
    './': 'page 2',
    './assets/a.js': 'a',
    './assets/b2.js': 'b2',
  }))
    server.set(path, body);
  const second = deploy(
    stored,
    '2',
    ['./', './assets/a.js', './assets/b2.js'],
    server,
  );
  await second.install();
  expect(second.requested).not.toContain(key('./assets/a.js'));
  server.clear();
  expect(await second.get('./', 'navigate')).toBe('page 2');
  // The server no longer has this bundle, but a tab from before may need it.
  expect(await second.get('./assets/b1.js')).toBe('b1');

  server.set(key('./'), 'page 3');
  await deploy(stored, '3', ['./'], server).install();
  expect([...stored.keys()]).toEqual(['other-app', 'homewalk-2', 'homewalk-3']);
});

it('does not take over when a file of the new version is missing', async () => {
  const stored: Stored = new Map();
  const broken = deploy(
    stored,
    '1',
    ['./', './assets/x.js'],
    site({ './': 'page' }),
  );
  await expect(broken.install()).rejects.toThrow('404');
});

it('does not mix a newer page into the cached version', async () => {
  const stored: Stored = new Map();
  const server = site({ './': 'page 1' });
  const worker = deploy(stored, '1', ['./'], server);
  await worker.install();
  server.set(key('./'), 'page 2');
  expect(await worker.get('./', 'navigate')).toBe('page 2');
  server.clear();
  expect(await worker.get('./', 'navigate')).toBe('page 1');
});
