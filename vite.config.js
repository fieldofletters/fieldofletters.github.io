import { defineConfig } from 'vite';

// The ground (src/data/site.bin) is fetched by world.js the moment the script runs, which is after the whole of the script
// has been downloaded and read: so the two came one after the other. So the page's own head starts the fetch, and world.js
// takes the answer (window.__ground, a promise of the bytes, or null if it failed, when it fetches for itself). It is a fetch and
// not a <link rel=preload>, since Safari's engine does not match a preload to the later fetch() and asked for the file twice.
// (Only a build knows the file's name, which carries a hash; the dev server starts no early fetch, and world.js fetches.)
const fetchGroundEarly = () => ({
  name: 'fetch-ground-early',
  transformIndexHtml: {
    order: 'post',
    handler(html, ctx) {
      const file = Object.keys(ctx.bundle ?? {}).find((name) => /^assets\/site-[^/]*\.bin$/.test(name));
      const code = `window.__ground=fetch('./${file}').then(function(r){return r.ok?r.arrayBuffer():null}).catch(function(){return null})`;
      return file ? [{ tag: 'script', children: code, injectTo: 'head-prepend' }] : [];
    },
  },
});

// Relative asset paths, so the build works from any folder of a site (a project page such as user.github.io/field-of-letters/, or the root of letterfarm.github.io).
export default defineConfig({ base: './', plugins: [fetchGroundEarly()] });
