// Filmic finish: HDR scene target, soft bloom on the brightest highlights, faint sun shafts,
// then one full-screen pass that tone maps (exactly once), grades, vignettes and adds grain.
//
//   const fx = createPostFX(renderer, scene, camera, { quality });
//   fx.render();                      // instead of renderer.render(scene, camera)
//   fx.setSize(width, height);        // on resize (the pixel ratio is re-read every frame anyway)
//   fx.params.bloom = 0.5;            // live-tweakable
//
// quality < 1 selects the phone path: quarter-resolution bloom with 3 mips instead of 5, no sun
// shafts. Either way the frame is: scene once -> a handful of small passes -> one full-res pass.
// If the device cannot render to (multisampled) half-float targets the whole thing degrades to a
// plain renderer.render(scene, camera), which looks exactly as the game did without this module.
//
// Extras beyond the contract: fx.supported / fx.samples (what was negotiated), fx.enabled (set
// false for a plain render, for A/B), fx.tuning (bloom threshold etc.), fx.dispose(), and an
// optional `samples` option (default 4) for the scene target's MSAA.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4( position.xy, 0.0, 1.0 );
  }`;

// Bright pass + first downsample. Works on exposure-scaled colour so the threshold is in
// "display white" units.
const PREFILTER = /* glsl */ `
  uniform sampler2D tMap;
  uniform vec2 uTexel;      // source texel
  uniform float uExposure;
  uniform float uThreshold;
  uniform float uKnee;
  uniform float uClamp;
  uniform vec2 uScale;      // the part of the source that holds the picture
  uniform vec2 uEdge;       // its last texel centre
  varying vec2 vUv;
  vec3 bright( vec2 uv, out float w ) {
    vec3 c = texture2D( tMap, min( uv, uEdge ) ).rgb * uExposure;
    // warm-weighted brightness: sunlit petals and white-hot glare pass, plain blue sky does not
    float l = 0.5 * ( c.r + c.g ) + 0.5 * ( min( c.r, c.g ) - c.b );
    float soft = clamp( l - uThreshold + uKnee, 0.0, 2.0 * uKnee );
    soft = soft * soft / ( 4.0 * uKnee + 1e-4 );
    c *= max( soft, l - uThreshold ) / max( l, 1e-4 );
    c = max( c, 0.0 );
    // soft ceiling: the sun disc is tens of thousands and the glare around it covers a lot of
    // screen, neither may swamp the chain
    float m = max( c.r, max( c.g, c.b ) );
    c *= 1.0 / ( 1.0 + m / uClamp );
    // the glare around the sun is blue-ish before the tone map whitens it; as a glow over dark
    // foliage that reads as a teal fog, so pull the glow towards a warm white
    float g = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    c = mix( vec3( g ) * vec3( 1.06, 0.98, 0.84 ), c, 0.45 );
    w = 1.0 / ( 1.0 + m ); // Karis-style weight against shimmer
    return c * w;
  }
  void main() {
    float w0, w1, w2, w3;
    vec2 uv = vUv * uScale;
    vec3 c = bright( uv + uTexel * vec2( -1.0, -1.0 ), w0 );
    c += bright( uv + uTexel * vec2( 1.0, -1.0 ), w1 );
    c += bright( uv + uTexel * vec2( -1.0, 1.0 ), w2 );
    c += bright( uv + uTexel * vec2( 1.0, 1.0 ), w3 );
    gl_FragColor = vec4( c / ( w0 + w1 + w2 + w3 ), 1.0 );
  }`;

// 13-tap downsample (Jimenez, "Next Generation Post Processing in Call of Duty")
const DOWN = /* glsl */ `
  uniform sampler2D tMap;
  uniform vec2 uTexel;
  varying vec2 vUv;
  void main() {
    vec2 t = uTexel;
    vec3 a = texture2D( tMap, vUv + t * vec2( -2.0, -2.0 ) ).rgb;
    vec3 b = texture2D( tMap, vUv + t * vec2( 0.0, -2.0 ) ).rgb;
    vec3 c = texture2D( tMap, vUv + t * vec2( 2.0, -2.0 ) ).rgb;
    vec3 d = texture2D( tMap, vUv + t * vec2( -2.0, 0.0 ) ).rgb;
    vec3 e = texture2D( tMap, vUv ).rgb;
    vec3 f = texture2D( tMap, vUv + t * vec2( 2.0, 0.0 ) ).rgb;
    vec3 g = texture2D( tMap, vUv + t * vec2( -2.0, 2.0 ) ).rgb;
    vec3 h = texture2D( tMap, vUv + t * vec2( 0.0, 2.0 ) ).rgb;
    vec3 i = texture2D( tMap, vUv + t * vec2( 2.0, 2.0 ) ).rgb;
    vec3 j = texture2D( tMap, vUv + t * vec2( -1.0, -1.0 ) ).rgb;
    vec3 k = texture2D( tMap, vUv + t * vec2( 1.0, -1.0 ) ).rgb;
    vec3 l = texture2D( tMap, vUv + t * vec2( -1.0, 1.0 ) ).rgb;
    vec3 m = texture2D( tMap, vUv + t * vec2( 1.0, 1.0 ) ).rgb;
    vec3 o = ( j + k + l + m ) * 0.125 + e * 0.125 + ( b + d + f + h ) * 0.0625 + ( a + c + g + i ) * 0.03125;
    gl_FragColor = vec4( o, 1.0 );
  }`;

// 3x3 tent upsample, drawn additively onto the next larger level
const UP = /* glsl */ `
  uniform sampler2D tMap;
  uniform vec2 uTexel;
  uniform float uGain;
  varying vec2 vUv;
  void main() {
    vec4 d = uTexel.xyxy * vec4( 1.0, 1.0, -1.0, 0.0 );
    vec3 s = texture2D( tMap, vUv - d.xy ).rgb + texture2D( tMap, vUv - d.wy ).rgb * 2.0 + texture2D( tMap, vUv - d.zy ).rgb;
    s += texture2D( tMap, vUv + d.zw ).rgb * 2.0 + texture2D( tMap, vUv ).rgb * 4.0 + texture2D( tMap, vUv + d.xw ).rgb * 2.0;
    s += texture2D( tMap, vUv + d.zy ).rgb + texture2D( tMap, vUv + d.wy ).rgb * 2.0 + texture2D( tMap, vUv + d.xy ).rgb;
    gl_FragColor = vec4( s * ( uGain / 16.0 ), 1.0 );
  }`;

// Sun shafts: radial smear of the bright pass towards the sun's screen position.
// Runs on a small target; the per-pixel jitter is hidden by the bilinear upsample and the grain.
const RAYS = /* glsl */ `
  uniform sampler2D tMap;
  uniform vec2 uSun;      // sun in uv
  uniform float uAspect;
  varying vec2 vUv;
  const int N = 20;
  void main() {
    vec2 delta = ( uSun - vUv );
    float dist = length( delta * vec2( uAspect, 1.0 ) );
    delta *= min( 1.0, 0.75 / max( dist, 1e-3 ) ) / float( N ); // never march further than 0.75 screen heights
    float jit = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
    vec2 uv = vUv + delta * jit;
    vec3 acc = vec3( 0.0 );
    float w = 1.0, wsum = 0.0;
    for ( int i = 0; i < N; i ++ ) {
      acc += texture2D( tMap, uv ).rgb * w;
      wsum += w;
      w *= 0.94;
      uv += delta;
    }
    float fall = 1.0 / ( 1.0 + 2.2 * dist * dist );
    gl_FragColor = vec4( acc / wsum * fall, 1.0 );
  }`;

// The only full-resolution full-screen draw. Mirrors three's OutputShader for tone mapping and
// colour space, with the grade in between.
const FINAL_VERT = /* glsl */ `
  precision highp float;
  attribute vec3 position;
  attribute vec2 uv;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4( position.xy, 0.0, 1.0 );
  }`;

const FINAL = /* glsl */ `
  precision highp float;
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform sampler2D tRays;
  uniform vec2 uBloomTexel;
  uniform float uBloom;
  uniform float uRays;
  uniform float uWarmth;
  uniform float uSaturation;
  uniform float uVignette;
  uniform float uGrain;
  uniform float uAspect;
  uniform float uSeed;
  uniform vec2 uScale;
  uniform vec2 uEdge;
  #include <tonemapping_pars_fragment>
  #include <colorspace_pars_fragment>
  varying vec2 vUv;

  float hash( vec2 p ) {
    vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
    p3 += dot( p3, p3.yzx + 33.33 );
    return fract( ( p3.x + p3.y ) * p3.z );
  }

  void main() {
    vec3 col = texture2D( tScene, min( vUv * uScale, uEdge ) ).rgb;

    // bloom and shafts were built from exposure-scaled colour, so undo that before the tone map
    #ifdef USE_BLOOM
      vec2 o = uBloomTexel * 0.5;
      vec3 glow = texture2D( tBloom, vUv + vec2( -o.x, -o.y ) ).rgb + texture2D( tBloom, vUv + vec2( o.x, -o.y ) ).rgb
                + texture2D( tBloom, vUv + vec2( -o.x, o.y ) ).rgb + texture2D( tBloom, vUv + vec2( o.x, o.y ) ).rgb;
      glow *= 0.25 * uBloom;
      #ifdef USE_RAYS
        glow += texture2D( tRays, vUv ).rgb * uRays * vec3( 1.0, 0.86, 0.66 );
      #endif
      col += glow / max( toneMappingExposure, 1e-3 );
    #endif

    #ifdef LINEAR_TONE_MAPPING
      col = LinearToneMapping( col );
    #elif defined( REINHARD_TONE_MAPPING )
      col = ReinhardToneMapping( col );
    #elif defined( CINEON_TONE_MAPPING )
      col = CineonToneMapping( col );
    #elif defined( ACES_FILMIC_TONE_MAPPING )
      col = ACESFilmicToneMapping( col );
    #elif defined( AGX_TONE_MAPPING )
      col = AgXToneMapping( col );
    #elif defined( NEUTRAL_TONE_MAPPING )
      col = NeutralToneMapping( col );
    #elif defined( CUSTOM_TONE_MAPPING )
      col = CustomToneMapping( col );
    #endif
    col = clamp( col, 0.0, 1.0 );

    // --- grade (display-referred linear)
    const vec3 LUMA = vec3( 0.2126, 0.7152, 0.0722 );
    float l0 = dot( col, LUMA );
    // warm white balance, luminance preserved
    vec3 warm = col * mix( vec3( 1.0 ), vec3( 1.08, 1.0, 0.89 ), uWarmth );
    col = warm * ( l0 / max( dot( warm, LUMA ), 1e-4 ) );
    // split tone: amber in the highlights, shadows lifted a touch towards a soft plum-brown
    float hi = smoothstep( 0.25, 0.95, l0 );
    col += uWarmth * hi * vec3( 0.024, 0.010, -0.018 ) * l0;
    float sh = 1.0 - smoothstep( 0.0, 0.22, l0 );
    col += uWarmth * sh * sh * vec3( 0.0105, 0.0085, 0.0090 );
    // saturation, a little stronger in the midtones than at the extremes
    float l1 = dot( col, LUMA );
    col = mix( vec3( l1 ), col, 1.0 + ( uSaturation - 1.0 ) * ( 0.6 + 0.4 * smoothstep( 0.0, 0.3, l1 ) ) );
    col = max( col, 0.0 );

    // --- vignette
    vec2 q = ( vUv - 0.5 ) * vec2( mix( 1.0, uAspect, 0.5 ), 1.0 ) * 2.0;
    float v = smoothstep( 0.9, 2.7, dot( q, q ) );
    col *= 1.0 - uVignette * v;

    gl_FragColor = vec4( col, 1.0 );
    #ifdef SRGB_TRANSFER
      gl_FragColor = sRGBTransferOETF( gl_FragColor );
    #endif

    // --- grain, in display space; triangular so it also dithers away banding in the sky
    #ifdef USE_GRAIN
      vec2 gp = gl_FragCoord.xy + uSeed * vec2( 37.0, 17.0 );
      float n = hash( gp ) + hash( gp + 11.7 ) - 1.0;
      float gl = dot( gl_FragColor.rgb, LUMA );
      gl_FragColor.rgb += n * uGrain * ( 0.35 + 0.65 * ( 1.0 - gl ) );
    #endif
  }`;

// Materials with toneMapped:false (the far mountains) used to bypass the tone map. Everything in
// the HDR target gets tone mapped, so those materials write the ACES pre-image of their colour
// while they are being drawn into our target; the result on screen is what it was before.
const INV_ACES_PARS = /* glsl */ `
  uniform float pfxInverse;   // 1 while rendering into the post-fx target with ACES
  uniform float pfxExposure;
  vec3 pfxInvACES( vec3 c ) {
    const mat3 I = mat3( vec3( 0.59719, 0.07600, 0.02840 ), vec3( 0.35458, 0.90834, 0.13383 ), vec3( 0.04823, 0.01566, 0.83777 ) );
    const mat3 O = mat3( vec3( 1.60475, -0.10208, -0.00327 ), vec3( -0.53108, 1.10813, -0.07276 ), vec3( -0.07367, -0.00605, 1.07602 ) );
    vec3 y = clamp( inverse( O ) * clamp( c, 0.0, 1.0 ), 0.0, 0.995 );
    vec3 a = 1.0 - 0.983729 * y;
    vec3 b = 0.4329510 * y - 0.0245786;
    vec3 k = 0.238081 * y + 0.000090537;
    vec3 x = ( b + sqrt( b * b + 4.0 * a * k ) ) / ( 2.0 * a );
    return max( inverse( I ) * x, 0.0 ) * ( 0.6 / max( pfxExposure, 1e-3 ) );
  }
`;

const TONE_DEFINES = {
  [THREE.LinearToneMapping]: 'LINEAR_TONE_MAPPING',
  [THREE.ReinhardToneMapping]: 'REINHARD_TONE_MAPPING',
  [THREE.CineonToneMapping]: 'CINEON_TONE_MAPPING',
  [THREE.ACESFilmicToneMapping]: 'ACES_FILMIC_TONE_MAPPING',
  [THREE.AgXToneMapping]: 'AGX_TONE_MAPPING',
  [THREE.NeutralToneMapping]: 'NEUTRAL_TONE_MAPPING',
  [THREE.CustomToneMapping]: 'CUSTOM_TONE_MAPPING',
};

export function createPostFX(renderer, scene, camera, { quality = 1, samples: wantSamples = 4 } = {}) {
  const phone = quality < 1;
  const params = { bloom: 0.5, warmth: 0.42, saturation: 1.1, vignette: 0.3, grain: 0.035 };
  // not part of the public contract; handy from the console
  const tuning = { threshold: 0.7, knee: 0.35, clamp: 0.5, spread: 1.0, rays: phone ? 0 : 0.2 };

  // --- capabilities: rendering to RGBA16F needs one of these on WebGL2 (linear filtering of
  // half-float textures is core). Without them there is no HDR target, so fall back to a plain render.
  const gl = renderer.getContext();
  const ext = renderer.extensions;
  const isGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  let supported = isGL2 && (ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'));
  let samples = 0;
  if (supported) {
    // multisampled float renderbuffers are optional too: ask what this driver offers
    let offered = [];
    try {
      offered = Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || []);
    } catch (e) {
      offered = [];
    }
    samples = offered.filter((s) => s <= wantSamples).reduce((a, b) => Math.max(a, b), 0);
    // foliage relies on alpha-to-coverage; without MSAA in the float target the canvas's own
    // antialiasing looks better than anything we could add, so step aside
    if (samples < 2 && wantSamples >= 2) supported = false;
  }

  if (!supported) {
    // same object shape, plain forward render: the game looks exactly as it does without post-fx
    return { params, tuning, supported, samples: 0, enabled: false, render: () => renderer.render(scene, camera), setSize() {}, dispose() {} };
  }

  // `enabled = false` bypasses everything (plain render to the canvas), for A/B comparison
  // `scale` (0..1] is how much of each side of the picture is really drawn: the scene goes into
  // that corner of its target and the last pass stretches it over the canvas. Nothing is resized
  // or reallocated when it changes, so it can change mid-drive without a missed frame.
  const api = { params, tuning, supported, samples, enabled: true, scale: 1, render, setSize, dispose };

  const size = new THREE.Vector2();
  const rtOpts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false, stencilBuffer: false };
  const sceneRT = new THREE.WebGLRenderTarget(4, 4, { ...rtOpts, depthBuffer: true, samples });
  sceneRT.texture.name = 'postfx.scene';

  const bloomDiv = phone ? 4 : 2; // first bloom level relative to the drawing buffer
  const LEVELS = phone ? 3 : 5;
  const levels = [];
  for (let i = 0; i < LEVELS; i++) levels.push(new THREE.WebGLRenderTarget(2, 2, rtOpts));
  const raysRT = phone ? null : new THREE.WebGLRenderTarget(2, 2, rtOpts);

  const mk = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const prefilter = mk(PREFILTER, { tMap: { value: sceneRT.texture }, uTexel: { value: new THREE.Vector2() }, uExposure: { value: 1 }, uThreshold: { value: 1 }, uKnee: { value: 0.5 }, uClamp: { value: 12 }, uScale: { value: new THREE.Vector2(1, 1) }, uEdge: { value: new THREE.Vector2(1, 1) } });
  const down = mk(DOWN, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const up = mk(UP, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } }, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, transparent: true });
  const rays = phone ? null : mk(RAYS, { tMap: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 } });
  const final = new THREE.RawShaderMaterial({
    name: 'postfx.final',
    vertexShader: FINAL_VERT,
    fragmentShader: FINAL,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tScene: { value: sceneRT.texture },
      tBloom: { value: levels[0].texture },
      tRays: { value: raysRT ? raysRT.texture : null },
      uBloomTexel: { value: new THREE.Vector2() },
      uBloom: { value: 0 },
      uRays: { value: 0 },
      uWarmth: { value: 0 },
      uSaturation: { value: 1 },
      uVignette: { value: 0 },
      uGrain: { value: 0 },
      uAspect: { value: 1 },
      uSeed: { value: 0 },
      uScale: { value: new THREE.Vector2(1, 1) },
      uEdge: { value: new THREE.Vector2(1, 1) },
      toneMappingExposure: { value: 1 },
    },
  });
  const quad = new FullScreenQuad(prefilter);
  const draw = (material, target) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  };

  // --- keep toneMapped:false materials looking as they did (see INV_ACES_PARS)
  const inverse = { pfxInverse: { value: 0 }, pfxExposure: { value: 1 } };
  const patched = new Set();
  let scanned = -1;
  function patchUntonemapped() {
    scene.traverse((o) => {
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (m.toneMapped !== false || patched.has(m) || m.isShaderMaterial) continue;
        patched.add(m);
        const prev = m.onBeforeCompile;
        const prevKey = m.customProgramCacheKey;
        m.onBeforeCompile = function (shader, r) {
          prev?.call(this, shader, r);
          if (!shader.fragmentShader.includes('#include <tonemapping_fragment>')) return;
          Object.assign(shader.uniforms, inverse);
          shader.fragmentShader = shader.fragmentShader
            .replace('void main() {', INV_ACES_PARS + '\nvoid main() {')
            .replace('#include <tonemapping_fragment>', 'if ( pfxInverse > 0.5 ) gl_FragColor.rgb = pfxInvACES( gl_FragColor.rgb );\n#include <tonemapping_fragment>');
        };
        m.customProgramCacheKey = function () {
          return (prevKey ? prevKey.call(this) : '') + '|pfxInvACES';
        };
        m.needsUpdate = true;
      }
    });
  }

  // --- the sun, for the shafts: taken from the scene's shadow-casting directional light
  let sunLight = null;
  const sunDir = new THREE.Vector3();
  const sunClip = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  function findSun() {
    sunLight = null;
    scene.traverse((o) => {
      if (o.isDirectionalLight && (!sunLight || o.intensity > sunLight.intensity)) sunLight = o;
    });
  }

  let toneKey = '';
  function syncDefines(useRays) {
    const key = [renderer.toneMapping, renderer.outputColorSpace, params.bloom > 0, useRays, params.grain > 0].join('|');
    if (key === toneKey) return;
    toneKey = key;
    const d = {};
    if (THREE.ColorManagement.getTransfer(renderer.outputColorSpace) === THREE.SRGBTransfer) d.SRGB_TRANSFER = '';
    const tone = TONE_DEFINES[renderer.toneMapping];
    if (tone) d[tone] = '';
    if (params.bloom > 0) d.USE_BLOOM = '';
    if (useRays) d.USE_RAYS = '';
    if (params.grain > 0) d.USE_GRAIN = '';
    final.defines = d;
    final.needsUpdate = true;
  }

  function resize() {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, size.x), h = Math.max(1, size.y);
    if (sceneRT.width === w && sceneRT.height === h) return;
    sceneRT.setSize(w, h);
    let lw = Math.max(1, Math.round(w / bloomDiv)), lh = Math.max(1, Math.round(h / bloomDiv));
    for (const rt of levels) {
      rt.setSize(lw, lh);
      lw = Math.max(1, Math.round(lw / 2));
      lh = Math.max(1, Math.round(lh / 2));
    }
    // shafts at a quarter of the drawing buffer
    raysRT?.setSize(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 4)));
  }

  function setSize() {
    // the drawing buffer is the source of truth: main.js may change the pixel ratio without a resize
    resize();
  }

  let frame = 0;
  function render() {
    if (!api.enabled) {
      inverse.pfxInverse.value = 0;
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    resize();
    if (scanned !== scene.children.length) {
      // cheap way to notice that the scene was (re)built; a full traverse only then
      scanned = scene.children.length;
      patchUntonemapped();
      findSun();
    }

    const info = renderer.info;
    const autoReset = info.autoReset;
    const autoClear = renderer.autoClear;
    if (autoReset) info.reset();
    info.autoReset = false; // so renderer.info describes the whole frame, not the last quad

    const exposure = renderer.toneMappingExposure;
    inverse.pfxInverse.value = renderer.toneMapping === THREE.ACESFilmicToneMapping ? 1 : 0;
    inverse.pfxExposure.value = exposure;

    // 1. the scene, once, into the multisampled HDR target (shadow map updates happen in here as usual)
    const w = sceneRT.width, h = sceneRT.height;
    const k = THREE.MathUtils.clamp(api.scale, 0.25, 1);
    const sw = Math.max(1, Math.round(w * k)), sh = Math.max(1, Math.round(h * k));
    sceneRT.viewport.set(0, 0, sw, sh);
    sceneRT.scissor.set(0, 0, sw, sh);
    sceneRT.scissorTest = k < 1;
    for (const m of [prefilter, final]) {
      m.uniforms.uScale.value.set(sw / w, sh / h);
      m.uniforms.uEdge.value.set((sw - 0.5) / w, (sh - 0.5) / h);
    }
    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera);
    inverse.pfxInverse.value = 0;

    renderer.autoClear = false;
    let useRays = false;
    if (params.bloom > 0) {
      // 2. bright pass straight to the first bloom level
      prefilter.uniforms.uTexel.value.set(1 / w, 1 / h);
      prefilter.uniforms.uExposure.value = exposure;
      prefilter.uniforms.uThreshold.value = tuning.threshold;
      prefilter.uniforms.uKnee.value = tuning.knee;
      prefilter.uniforms.uClamp.value = tuning.clamp;
      draw(prefilter, levels[0]);

      // 3. down the chain
      for (let i = 1; i < LEVELS; i++) {
        down.uniforms.tMap.value = levels[i - 1].texture;
        down.uniforms.uTexel.value.set(1 / levels[i - 1].width, 1 / levels[i - 1].height);
        draw(down, levels[i]);
      }

      // 4. sun shafts from the quarter-resolution bright pass, before the up pass changes it
      if (rays && tuning.rays > 0 && sunLight) {
        sunDir.copy(sunLight.position).sub(sunLight.target.position).normalize();
        camera.getWorldDirection(fwd);
        const facing = sunDir.dot(fwd);
        if (facing > 0.15) {
          tmp.copy(camera.position).addScaledVector(sunDir, 1000);
          sunClip.copy(tmp).project(camera);
          const fade = THREE.MathUtils.smoothstep(facing, 0.15, 0.55) * (1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(sunClip.x), Math.abs(sunClip.y)), 1.0, 1.8));
          if (fade > 0.003) {
            useRays = true;
            rays.uniforms.tMap.value = levels[1].texture;
            rays.uniforms.uSun.value.set(sunClip.x * 0.5 + 0.5, sunClip.y * 0.5 + 0.5);
            rays.uniforms.uAspect.value = w / h;
            draw(rays, raysRT);
            final.uniforms.uRays.value = tuning.rays * fade;
          }
        }
      }

      // 5. and back up, each level added onto the one above
      for (let i = LEVELS - 1; i > 0; i--) {
        up.uniforms.tMap.value = levels[i].texture;
        up.uniforms.uTexel.value.set(1 / levels[i].width, 1 / levels[i].height);
        up.uniforms.uGain.value = tuning.spread;
        draw(up, levels[i - 1]);
      }
    }

    // 6. composite, tone map, grade, vignette, grain: one pass to the canvas
    syncDefines(useRays);
    const u = final.uniforms;
    u.uBloomTexel.value.set(1 / levels[0].width, 1 / levels[0].height);
    u.uBloom.value = params.bloom / LEVELS;
    u.uWarmth.value = params.warmth;
    u.uSaturation.value = params.saturation;
    u.uVignette.value = params.vignette;
    // grain is per device pixel; on a low pixel ratio it gets magnified, so ease it off
    u.uGrain.value = params.grain * THREE.MathUtils.clamp(renderer.getPixelRatio() / 2, 0.5, 1); // the canvas's own pixels, whatever the scale
    u.uAspect.value = w / h;
    u.uSeed.value = frame = (frame + 1) % 1024;
    u.toneMappingExposure.value = exposure;
    draw(final, null);

    renderer.autoClear = autoClear;
    info.autoReset = autoReset;
  }

  function dispose() {
    sceneRT.dispose();
    levels.forEach((rt) => rt.dispose());
    raysRT?.dispose();
    [prefilter, down, up, rays, final].forEach((m) => m?.dispose());
    quad.dispose();
  }

  return api;
}
