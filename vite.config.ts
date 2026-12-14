import { defineConfig } from 'vite';

// Use relative URLs for both root and subdirectory hosting. Keep renderer
// code independently cacheable when the editor or the sample changes.
export default defineConfig({
  base: './',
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
