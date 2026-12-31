import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

// List the finished build in the service worker so that one visit is enough to
// work offline, and name its cache after the content of that build.
function precache(): Plugin {
  return {
    name: 'homewalk-precache',
    apply: 'build',
    async writeBundle({ dir }) {
      if (!dir) return;
      const entries = await readdir(dir, {
        recursive: true,
        withFileTypes: true,
      });
      const files = entries
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .map((path) => ({
          path,
          url: './' + path.slice(join(dir, '/').length).replaceAll('\\', '/'),
        }))
        .filter(({ url }) => url !== './sw.js' && !url.endsWith('.map'))
        .sort((a, b) => (a.url < b.url ? -1 : 1));
      const hash = createHash('sha256');
      for (const { path, url } of files)
        hash.update(url).update(await readFile(path));
      const urls = files.map(({ url }) =>
        url === './index.html' ? './' : url,
      );
      const target = join(dir, 'sw.js');
      let worker = await readFile(target, 'utf8');
      hash.update(worker);
      for (const [from, to] of [
        [
          "const VERSION = 'dev';",
          `const VERSION = '${hash.digest('hex').slice(0, 12)}';`,
        ],
        ["const FILES = ['./'];", `const FILES = ${JSON.stringify(urls)};`],
      ] as const) {
        if (!worker.includes(from)) this.error(`sw.js is missing: ${from}`);
        worker = worker.replace(from, () => to);
      }
      await writeFile(target, worker);
    },
  };
}

// Use relative URLs for both root and subdirectory hosting. Keep renderer
// code independently cacheable when the editor or the sample changes.
export default defineConfig({
  base: './',
  plugins: [precache()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three-core',
              test: /[\\/]three[\\/]build[\\/]three\.core\.js$/,
            },
            {
              name: 'three-renderer',
              test: /[\\/]three[\\/]build[\\/]three\.module\.js$/,
            },
          ],
        },
      },
    },
  },
});
