// The test rack as a small site of its own, with relative links, to publish or open anywhere: node scripts/racksite.mjs [folder] (dist/rack-site).
import { renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';

// it has no villagers and no village, so it leaves their voices and their pictures behind
const only = { 'audio/voices.ts': ['voices/*.ogg', 'voices/{sheep,monkey,chicken}_*.ogg'], 'ui/icons.ts': ['ui/*.webp', 'ui/{sheep,monkey,chicken}*.webp'] };
const lean = {
  name: 'lean',
  enforce: 'pre',
  transform(code, id) {
    for (const [file, [all, few]] of Object.entries(only)) if (id.endsWith(file)) return code.replace(all, few);
  },
};
const outDir = resolve(process.argv[2] ?? 'dist/rack-site');
await build({ configFile: false, base: './', publicDir: false, plugins: [lean], logLevel: 'warn', build: { target: 'es2022', outDir, emptyOutDir: true, chunkSizeWarningLimit: 2500, modulePreload: false, rolldownOptions: { input: 'rack.html' } } });
renameSync(`${outDir}/rack.html`, `${outDir}/index.html`);
console.log(`wrote ${outDir}`);
