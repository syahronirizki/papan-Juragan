import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** What each part of the page is made of, besides the parts above it. src/patient.ts fetches all of a part before the browser asks for it. */
const PARTS = {
  main: ['/src/main.tsx'],
  scene: ['/src/scene/stage.ts', '/src/scene/open.ts', '/src/scene/quality.ts', '/GLTFLoader.js', '/KTX2Loader.js', '/meshopt_decoder.module.js'],
  plaza: ['/src/scene/plaza.ts', '/@dimforge/rapier3d-compat/dist/rapier.mjs'],
};
/** The fonts have a style sheet but no script. Of their files, these are what every visitor needs; the browser asks for the others when a name has such letters. */
const FONTS = /\/fonts-[^/]*\.css$|-latin-(400|wght)-normal-[^/]*\.woff2$/;

const parts: Plugin = {
  name: 'parts',
  // Only now the files have their final size: Vite still changes scripts after it has made the page.
  writeBundle: {
    order: 'post',
    handler({ dir }, bundle) {
      const chunks = Object.values(bundle).filter((file) => file.type === 'chunk');
      const names: Record<string, string[]> = { fonts: Object.keys(bundle).filter((file) => FONTS.test(file)) };
      if (names.fonts!.length !== 3) throw new Error(`Expected a style sheet and two fonts, not ${names.fonts!.join()}`);
      const known = new Set(chunks.filter(({ isEntry }) => isEntry).map(({ fileName }) => fileName)); // the entry is what does the fetching
      for (const [part, modules] of Object.entries(PARTS)) {
        const files: string[] = [];
        const take = (chunk: (typeof chunks)[number]) => {
          if (known.has(chunk.fileName)) return;
          known.add(chunk.fileName);
          files.push(chunk.fileName, ...(chunk.viteMetadata?.importedCss ?? []));
          for (const name of chunk.imports) take(chunks.find(({ fileName }) => fileName === name)!);
        };
        for (const module of modules) {
          const chunk = chunks.find(({ moduleIds }) => moduleIds.some((id) => id.endsWith(module)));
          if (!chunk) throw new Error(`${module} is in no script, so it cannot be listed for "${part}"`);
          take(chunk);
        }
        names[part] = files;
      }
      const lists = Object.fromEntries(Object.entries(names).map(([part, files]) => [part, Object.fromEntries(files.map((file) => [file, statSync(`${dir}/${file}`).size]))]));
      const page = `${dir}/index.html`;
      writeFileSync(page, readFileSync(page, 'utf8').replace('</head>', () => `<script type="application/json" id="parts">${JSON.stringify(lists)}</script></head>`));
    },
  },
};

export default defineConfig({
  // JSX needs no plugin: Vite reads from tsconfig.json that it is Preact's.
  // Every asset stays a hashed file on our own host: cacheable, and no data: exceptions in the CSP.
  // Vite would fetch the scripts of a part all at once and only once, so src/patient.ts does it instead.
  build: { assetsInlineLimit: 0, modulePreload: false, rolldownOptions: { output: { entryFileNames: 'assets/start-[hash].js' } } },
  plugins: [parts],
});
