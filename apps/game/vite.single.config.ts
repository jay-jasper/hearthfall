// One self-contained hearthfall.html: all JS and CSS inlined, opens by double-click (file://), no server.
import { renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import base from './vite.config.ts';

const outDir = fileURLToPath(new URL('./release', import.meta.url));

/** Vite names the page after its entry (index.html); give the release its own name. */
const rename = (): Plugin => ({
  name: 'hearthfall-rename',
  apply: 'build',
  closeBundle() {
    renameSync(`${outDir}/index.html`, `${outDir}/hearthfall.html`);
  },
});

export default mergeConfig(
  base,
  defineConfig({
    base: './',
    plugins: [viteSingleFile({ removeViteModuleLoader: true }), rename()],
    build: {
      outDir,
      emptyOutDir: true,
      assetsInlineLimit: Number.MAX_SAFE_INTEGER,
      cssCodeSplit: false,
      modulePreload: false,
      reportCompressedSize: true,
    },
  }),
);
