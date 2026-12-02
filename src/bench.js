// ?bench: a fixed measure of what a frame costs, the same on every device and every version.
//
// It puts the tractor in a few set places, and in each finds out
//   - how much is drawn (triangles and draw calls a frame, all passes together),
//   - how evenly frames arrive (median and 95th-centile interval),
//   - what the main picture costs (shadows and mirrors apart: they are drawn once). A browser will not draw faster than the screen refreshes, so a frame
//     that takes 4 ms and one that takes 14 both arrive every 16.7. So the picture is drawn twice
//     a refresh, then three times, and so on until frames start arriving late: the cost of one is
//     the interval at that point divided by the count. (Where the GPU will say how long it took,
//     that is recorded too.)
// The result is shown on the page, kept as window.sunflower.bench.result, and printed to the console
// as one line of JSON, so that a script can run it after every change and keep the scores.
const PLACES = [
  { name: 'field, behind', x: 0, z: -60, heading: 0, cab: false },
  { name: 'field, cab', x: 0, z: -60, heading: 0, cab: true },
  { name: 'field, across rows', x: 0, z: -60, heading: Math.PI / 2, cab: false },
  { name: 'wood', x: 600, z: 0, heading: 0, cab: false },
];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const centile = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];

export async function runBench({ renderer, probe, tractor, state, quality }) {
  const gl = renderer.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;left:8px;top:8px;z-index:9;margin:0;padding:8px 10px;background:rgba(0,0,0,.72);color:#f5ecd2;font:11px/1.45 ui-monospace,monospace;white-space:pre-wrap;max-width:92vw;pointer-events:none';
  document.body.appendChild(box);
  const say = (t) => (box.textContent = t);
  probe.on = true;
  renderer.info.autoReset = false;

  // frame intervals, and what was drawn, over `ms`
  const watch = async (ms) => {
    const gaps = [];
    let last = 0, on = true;
    const tick = (now) => { if (last) gaps.push(now - last); last = now; if (on) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const drawn0 = probe.drawn;
    renderer.info.reset();
    await wait(ms);
    on = false;
    const n = Math.max(1, probe.drawn - drawn0);
    return { gaps, triangles: Math.round(renderer.info.render.triangles / n), calls: Math.round(renderer.info.render.calls / n) };
  };
  // GPU time of whole frames, where the browser gives it
  const gpuTime = async () => {
    if (!ext) return null;
    const times = [];
    let q = null;
    probe.before = () => { if (!q) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); q.open = true; } };
    probe.after = () => { if (q && q.open) { gl.endQuery(ext.TIME_ELAPSED_EXT); q.open = false; const mine = q; const poll = () => { if (gl.getQueryParameter(mine, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) times.push(gl.getQueryParameter(mine, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(mine); q = null; } else requestAnimationFrame(poll); }; requestAnimationFrame(poll); } };
    await wait(1800);
    probe.before = probe.after = null;
    await wait(200);
    return times.length > 5 ? +centile(times, 0.5).toFixed(2) : null;
  };

  const rows = [];
  const refresh = centile((await watch(700)).gaps, 0.5);
  for (const place of PLACES) {
    say(`measuring: ${place.name} …`);
    Object.assign(tractor.state, { x: place.x, z: place.z, heading: place.heading, speed: 0 });
    state.cab = place.cab;
    state.yaw = place.heading;
    state.pitch = place.cab ? -0.1 : -0.3;
    state.dist = 9;
    await wait(2500); // the ground around is planted, the camera comes to rest
    probe.repeat = 1;
    const base = await watch(2000);
    const gpu = await gpuTime();
    // Draw the picture k times a refresh, for a run of k. Frames arrive only on a refresh, so k
    // pictures costing c each arrive every ceil(k c / refresh) refreshes: each k says c is no
    // more than gap / k and more than (gap - refresh) / k, and between them they close in on it.
    let lo = 0, hi = Infinity;
    for (const k of [1, 2, 3, 4, 5, 7, 9, 11, 13]) {
      probe.repeat = k;
      await wait(200);
      const gap = Math.round(centile((await watch(600)).gaps, 0.5) / refresh) * refresh;
      hi = Math.min(hi, gap / k);
      lo = Math.max(lo, (gap - refresh) / k);
      if (gap > refresh * 6.5) break;
    }
    const cost = lo < hi ? (lo + hi) / 2 : hi;
    probe.repeat = 1;
    rows.push({ place: place.name, triangles: base.triangles, calls: base.calls, frame: +centile(base.gaps, 0.5).toFixed(1), frame95: +centile(base.gaps, 0.95).toFixed(1), cost: +cost.toFixed(2), gpu });
  }
  probe.on = false;
  renderer.info.autoReset = true;
  const sum = (k) => (rows.every((r) => r[k] != null) ? +rows.reduce((a, r) => a + r[k], 0).toFixed(2) : null);
  const result = { quality, pixelRatio: +renderer.getPixelRatio().toFixed(2), canvas: [renderer.domElement.width, renderer.domElement.height], refresh: +refresh.toFixed(1), score: { cost: sum('cost'), gpu: sum('gpu'), triangles: sum('triangles') }, rows };
  const pad = (v, n) => String(v ?? '-').padStart(n);
  say(
    `sunflower bench · quality ${quality} · ${result.canvas.join('×')} · refresh ${result.refresh} ms\n` +
      `${'place'.padEnd(20)}${pad('tris', 9)}${pad('calls', 6)}${pad('frame', 7)}${pad('p95', 6)}${pad('cost', 7)}${pad('gpu', 7)}\n` +
      rows.map((r) => `${r.place.padEnd(20)}${pad(r.triangles, 9)}${pad(r.calls, 6)}${pad(r.frame, 7)}${pad(r.frame95, 6)}${pad(r.cost, 7)}${pad(r.gpu, 7)}`).join('\n') +
      `\ncost of the four together: ${result.score.cost ?? '-'} ms (lower is better)`
  );
  console.log('SUNFLOWER_BENCH ' + JSON.stringify(result));
  return result;
}
