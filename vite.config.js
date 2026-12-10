import { defineConfig } from 'vite';

// The ground (src/data/site.bin) is fetched by world.js the moment the script runs, which is after the whole
// of the script has been downloaded and read: so the two came one after the other. Told of the file in the page,
// the browser fetches it beside the script. (Only a build knows the file's name, which carries a hash.)
const preloadGround = () => ({
  name: 'preload-ground',
  transformIndexHtml: {
    order: 'post',
    handler(html, ctx) {
      const file = Object.keys(ctx.bundle ?? {}).find((name) => /^assets\/site-[^/]*\.bin$/.test(name));
      return file ? [{ tag: 'link', attrs: { rel: 'preload', as: 'fetch', href: `./${file}`, crossorigin: '' }, injectTo: 'head-prepend' }] : [];
    },
  },
});

// Relative asset paths, so the build works from any folder of a site (josephfus.co/sunflowers/).
export default defineConfig({ base: './', plugins: [preloadGround()] });
