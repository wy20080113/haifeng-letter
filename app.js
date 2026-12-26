import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';

/* ────────────────────────────────────────────────────────────────────────────
   海风来信 · real-time seaside daydream
   A sitting, touch-responsive XiaoChun in a living coastal meadow.
   All environment geometry and animation are authored here for this gift.
   ──────────────────────────────────────────────────────────────────────────── */
const $ = (s) => document.querySelector(s);
const stage = $('#stage'), canvas = $('#scene'), loading = $('#loading'), errBox = $('#error');
const loadBar = $('#loadBar'), loadPct = $('#loadPct'), loadSub = $('#loadSub');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const smallViewport = matchMedia('(max-width:760px)').matches;
const compactQuality = smallViewport || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
const RND = (() => { let a = 20261225; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();
const rand = (a, b) => a + (b - a) * RND();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const DEG = Math.PI / 180;

const progress = (p, text) => {
  const q = clamp(p, 0, 100);
  loadBar.style.width = q + '%';
  loadPct.textContent = String(Math.round(q)).padStart(2, '0') + '%';
  if (text) loadSub.textContent = text;
};

function showError(message) {
  $('#errorText').textContent = message || '这台设备暂时没有打开实时 3D。可以先看看新版海报，或再试一次。';
  errBox.classList.add('show');
  loading.classList.add('done');
  stage.dataset.ready = 'error';
}
$('#retryBtn').addEventListener('click', () => location.reload());

/* ── renderer / camera / shared uniforms ──────────────────────────────────── */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (e) {
  showError('这台设备暂时打不开实时 3D。可以先看看新版海报，或在支持 WebGL 的浏览器里再试一次。');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, compactQuality ? 1.6 : 2));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = .985;
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe4f2e0, 5.2, 18.8);
const camera = new THREE.PerspectiveCamera(33, innerWidth / innerHeight, 0.045, 180);
const timeU = { value: 0 };
const windU = { value: new THREE.Vector2(0.9, 0.38) };
const windStrengthU = { value: 1.0 };

/* ── original procedural sky, sun and clouds ──────────────────────────────── */
const sunDirection = new THREE.Vector3(0.19, 0.048, -0.955).normalize();

/* ── living seaside weather: clear breeze → gusty wind → gentle rain ─────── */
const weather = {
  index: 0, wind: 0, rain: 0, targetWind: 0, targetRain: 0, changedAt: -99,
  modes: [
    { id: 'sun', label: '晴 · 微风', icon: '☀', targetWind: 0, targetRain: 0, speech: '天晴啦，海风刚刚好。' },
    { id: 'wind', label: '海风起', icon: '≋', targetWind: 1, targetRain: 0, speech: '起风啦——快帮我按住头发！' },
    { id: 'rain', label: '细雨', icon: '☂', targetWind: .22, targetRain: 1, speech: '呀，下雨了！快躲到我的袖子下面来。' }
  ]
};
let weatherRain = null; const weatherDrops = [];
function makeWeatherRain() {
  const N = 340, pos = new Float32Array(N * 6), drops = [];
  for (let i = 0; i < N; i++) {
    const d = { x: rand(-2.8, 2.8), y: rand(.1, 5.6), z: rand(-.9, 3.2), len: rand(.11, .24), speed: rand(5.2, 8.4) };
    drops.push(d); pos[i * 6] = pos[i * 6 + 3] = d.x; pos[i * 6 + 1] = d.y; pos[i * 6 + 4] = d.y + d.len; pos[i * 6 + 2] = pos[i * 6 + 5] = d.z;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.LineBasicMaterial({ color: 0xe4f5ff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false });
  weatherRain = new THREE.LineSegments(g, m); weatherRain.frustumCulled = false; weatherRain.visible = false; weatherRain.renderOrder = 20; scene.add(weatherRain); weatherDrops.push(...drops);
}
makeWeatherRain();
const weatherVeilEl = document.getElementById('weatherVeil');
const weatherBtnEl = document.getElementById('weatherBtn');
const weatherIconEl = document.getElementById('weatherIcon');
const weatherLabelEl = document.getElementById('weatherLabel');
const fogSunny = new THREE.Color(0xe4f2e0), fogRainy = new THREE.Color(0x829eaf);
function updateWeather(t, dt) {
  const k = 1 - Math.exp(-dt * 1.55);
  weather.wind += (weather.targetWind - weather.wind) * k;
  weather.rain += (weather.targetRain - weather.rain) * k;
  const r = weather.rain, w = weather.wind;
  renderer.toneMappingExposure = .985 + w * .035 - r * .22;
  sun.intensity = 2.22 * (1 - r * .68) + w * .08;
  hemi.intensity = 1.48 * (1 - r * .18);
  warmRim.intensity = 1.02 * (1 - r * .70) + w * .12;
  seaFill.intensity = .42 + r * .13;
  faceFill.intensity = .24 * (1 - r * .24) + w * .035;
  leafFill.intensity = .18 * (1 - r * .28);
  // Physical wetness only on the meadow and timber: darker, glossier ground while the
  // heroine's silk/cotton colours and trims remain untouched by the weather.
  if (terrain && terrain.material) {
    terrain.material.roughness = .98 - r * .27 - w * .02;
    terrain.material.metalness = r * .05;
    terrain.material.color.setRGB(1 - r * .10, .976 - r * .045, .914 - r * .105);
  }
  scene.fog.color.copy(fogSunny).lerp(fogRainy, r);
  scene.fog.near = 5.2 - r * 1.8; scene.fog.far = 18.8 - r * 5.3;
  if (weatherVeilEl) weatherVeilEl.style.opacity = (r * .86).toFixed(3);
  if (weatherRain) {
    weatherRain.visible = r > .015; weatherRain.material.opacity = r * .66;
    if (weatherRain.visible) {
      const arr = weatherRain.geometry.attributes.position.array, slant = .16 + w * .34;
      for (let i = 0; i < weatherDrops.length; i++) {
        const d = weatherDrops[i]; d.y -= d.speed * dt; d.x += slant * dt * 1.8;
        if (d.y < groundHeight(d.x, d.z) - .04) { d.y = rand(4.8, 6.2); d.x = rand(-2.9, 2.9); d.z = rand(-.9, 3.2); }
        const a = i * 6; arr[a] = d.x; arr[a + 1] = d.y; arr[a + 2] = d.z; arr[a + 3] = d.x + slant * .12; arr[a + 4] = d.y + d.len; arr[a + 5] = d.z;
      }
      weatherRain.geometry.attributes.position.needsUpdate = true;
    }
  }
}

function makeSky() {
  const geo = new THREE.SphereGeometry(74, 64, 40);
  const sides = [[-0.55, '#ffe1b8'], [-0.06, '#fff0c9'], [0.0, '#fff4d2'], [0.035, '#d3f6f5'], [0.105, '#9aebf2'], [0.20, '#68d9f3'], [0.34, '#43c3ef'], [0.58, '#24a9e3'], [1.0, '#197fcc']];
  const stops = sides.map(([h, hex]) => [h, new THREE.Color(hex)]);
  const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / 74;
    let k = 0; while (k < stops.length - 2 && h > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1];
    c.copy(a[1]).lerp(b[1], clamp((h - a[0]) / (b[0] - a[0]), 0, 1));
    // A soft, warm solar scattering washes the hemisphere facing the sun.
    const dx = pos.getX(i) / 74, dz = pos.getZ(i) / 74;
    const toward = Math.max(0, dx * sunDirection.x + dz * sunDirection.z);
    c.lerp(new THREE.Color('#fff1ce'), toward * 0.18 * Math.max(0, 1 - Math.abs(h - 0.1) * 2.2));
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -12;
  mesh.frustumCulled = false;
  scene.add(mesh);

  const glow = document.createElement('canvas'); glow.width = glow.height = 256;
  const g = glow.getContext('2d');
  const rg = g.createRadialGradient(128, 128, 2, 128, 128, 126);
  rg.addColorStop(0, 'rgba(255,253,238,1)');
  rg.addColorStop(.055, 'rgba(255,248,221,.99)');
  rg.addColorStop(.13, 'rgba(255,232,181,.68)');
  rg.addColorStop(.30, 'rgba(255,220,171,.27)');
  rg.addColorStop(.57, 'rgba(255,224,182,.09)');
  rg.addColorStop(1, 'rgba(255,232,191,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(glow); tex.colorSpace = THREE.SRGBColorSpace;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: .92, toneMapped: false }));
  halo.position.copy(sunDirection).multiplyScalar(64);
  halo.scale.setScalar(27);
  halo.renderOrder = -8;
  scene.add(halo);

  function cloudTex(seed) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 160;
    const x = c.getContext('2d'), r = (() => { let a = seed; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
    for (let i = 0; i < 25; i++) {
      const px = 70 + r() * 372, py = 88 + (r() - .5) * 38, rx = 35 + r() * 80, ry = 11 + r() * 23;
      x.save(); x.translate(px, py); x.scale(1, ry / rx);
      const gr = x.createRadialGradient(0, 0, 1, 0, 0, rx);
      gr.addColorStop(0, 'rgba(255,248,233,.28)'); gr.addColorStop(.45, 'rgba(255,244,226,.15)'); gr.addColorStop(1, 'rgba(255,244,226,0)');
      x.fillStyle = gr; x.beginPath(); x.arc(0, 0, rx, 0, Math.PI * 2); x.fill(); x.restore();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const ct1 = cloudTex(51), ct2 = cloudTex(113), ct3 = cloudTex(177);
  const clouds = [[-.52, 17, 34, 6.8, 1, .71, -.06], [-.14, 20, 31, 5.6, 2, .60, .025], [.25, 22, 39, 7.8, 1, .67, .035], [.58, 13.5, 24, 4.6, 3, .52, -.025], [-.88, 12.8, 27, 5.4, 2, .48, .03], [1.13, 16, 33, 6.5, 3, .49, .02], [2.05, 17, 36, 7.1, 1, .43, -.02], [-2.12, 14, 30, 5.8, 3, .46, .035], [3.05, 19, 31, 6.3, 2, .55, .03]];
  for (const [a, y, w, h, which, op, rot] of clouds) {
    const sm = new THREE.SpriteMaterial({ map: which === 1 ? ct1 : which === 2 ? ct2 : ct3, transparent: true, opacity: op, depthWrite: false, fog: false, toneMapped: false, rotation: rot });
    const sp = new THREE.Sprite(sm); sp.position.set(Math.sin(a) * 57, y, -Math.cos(a) * 57); sp.scale.set(w, h, 1); sp.renderOrder = -9; scene.add(sp);
  }
}
makeSky();

/* ── living sea: procedural swells, sun-path and shore foam ───────────────── */
function makeOcean() {
  const geo = new THREE.CircleGeometry(72, 128);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeU, uSunDir: { value: sunDirection }, uHorizon: { value: new THREE.Color('#d8e9df') } },
    vertexShader: `
      varying vec3 vW;
      void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }
    `,
    fragmentShader: `
      varying vec3 vW; uniform float uTime; uniform vec3 uSunDir; uniform vec3 uHorizon;
      float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
      float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y); }
      float fbm(vec2 p){ float v=0.0,a=.5; for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.07+vec2(3.1,1.7);a*=.5;} return v; }
      float wave(vec2 p,float t){
        return sin(p.x*.29+p.y*.21+t*.54)*.46 + sin(p.x*.62-p.y*.47-t*.76)*.24 + fbm(p*.78+vec2(t*.13,-t*.11))*1.1 + noise(p*2.6-vec2(t*.25,t*.18))*.34;
      }
      void main(){
        vec2 p=vW.xz;
        float e=.22;
        float h=wave(p,uTime);
        float nx=(wave(p+vec2(e,0.0),uTime)-h)/e;
        float nz=(wave(p+vec2(0.0,e),uTime)-h)/e;
        vec3 N=normalize(vec3(-nx*.105,1.0,-nz*.105));
        vec3 V=normalize(cameraPosition-vW);
        float fres=pow(1.0-clamp(dot(V,N),0.0,1.0),3.0);
        float band=smoothstep(1.5,10.0,length(p));
        vec3 shallow=vec3(.055,.36,.395), lagoon=vec3(.03,.24,.34), deep=vec3(.012,.092,.21);
        vec3 col=mix(shallow,lagoon,band);
        col=mix(col,deep,smoothstep(9.0,48.0,length(p)));
        col=mix(col,col+vec3(.11,.085,.045),fres*.75);
        col=mix(col,uHorizon*.92,fres*.26);
        // soft drifting sky reflections
        float streak=fbm(p*vec2(.38,.75)+vec2(uTime*.06,-uTime*.035));
        col+=vec3(.22,.29,.25)*smoothstep(.56,.8,streak)*(.28+.72*fres);
        // scattered sun path and tiny warm glints
        vec3 R=reflect(-V,N);
        float sunSpec=pow(max(dot(R,normalize(uSunDir)),0.0),190.0);
        float glow=pow(max(dot(R,normalize(uSunDir)),0.0),18.0);
        float glitter=smoothstep(.73,.93,noise(p*3.4+vec2(uTime*.44,-uTime*.3)))*smoothstep(.5,.82,streak);
        col+=vec3(1.0,.78,.46)*(sunSpec*2.4+glow*.09+glitter*.42*.7);
        // gentle shore foam ring where water laps the meadow island
        float ang=atan(p.y,p.x);
        float rad=length(p)+sin(ang*7.0+uTime*.22)*.18+noise(p*1.3+uTime*.1)*.28;
        float lap=8.35+sin(uTime*.48+ang*3.0)*.16;
        float foam=smoothstep(.34,0.0,abs(rad-lap))*smoothstep(.24,.68,fbm(p*3.3+vec2(uTime*.2,0.0)));
        foam+=smoothstep(.15,0.0,abs(rad-(lap-.42+sin(uTime*.33)*.12)))*.25*smoothstep(.38,.76,noise(p*5.0));
        col=mix(col,vec3(.94,.94,.85),clamp(foam,0.0,1.0)*.58);
        float haze=smoothstep(22.0,68.0,distance(cameraPosition,vW));
        col=mix(col,uHorizon,haze*.92);
        gl_FragColor=vec4(col,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const ocean = new THREE.Mesh(geo, mat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -0.172;
  ocean.renderOrder = -5;
  ocean.frustumCulled = false;
  scene.add(ocean);
}
makeOcean();

/* ── meadow terrain: gently rolling coastal dune with a sunlit patch for her ─ */
function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  const rolling = 0.057 * Math.sin(x * .62 + .4) * Math.cos(z * .55 - .1) + 0.024 * Math.sin(x * 1.12 - z * .72 + 1.2);
  const dune = 0.24 * Math.exp(-(((x - 3.0) ** 2) / 5.6 + ((z + 4.2) ** 2) / 4.3))
             + 0.16 * Math.exp(-(((x + 3.7) ** 2) / 5.0 + ((z + 2.9) ** 2) / 3.4))
             + 0.09 * Math.exp(-(((x + .7) ** 2) / 3.1 + ((z + 5.0) ** 2) / 2.6));
  const flat = smooth(.25, 1.45, r);
  let h = 0.008 + (rolling * .72 + dune * .9) * flat;
  h += 0.028 * smooth(1.0, 2.5, r);
  // The far rim slips under the sea, giving the flowers a real island horizon.
  h = mix(h, -0.44, smooth(7.2, 14.0, r));
  return h;
}
let terrain, contactShadow = null;
function makeTerrain() {
  const RINGS = 84, SEGS = 160, R = 15;
  const pos = [], col = [], uv = [], idx = [];
  const cDark = new THREE.Color('#6d9277'), cMid = new THREE.Color('#a3ba8d'), cLight = new THREE.Color('#d8cfa3'), cGold = new THREE.Color('#e0c488'), c = new THREE.Color();
  pos.push(0, groundHeight(0, 0), 0); col.push(cMid.r, cMid.g, cMid.b); uv.push(.5, .5);
  for (let i = 1; i <= RINGS; i++) {
    const t = i / RINGS, r = R * Math.pow(t, 0.86);
    for (let j = 0; j < SEGS; j++) {
      const a = j / SEGS * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, h = groundHeight(x, z);
      pos.push(x, h, z); uv.push(x / 7.8 + .5, z / 7.8 + .5);
      const n = Math.sin(x * .36 + Math.cos(z * .28) * 2.0) * .5 + .5;
      const patch = Math.sin(x * .92 + z * .38 + 1.4) * .5 + .5;
      c.copy(cMid).lerp(cLight, n * .52 + patch * .20);
      if (Math.hypot(x + 1.0, z - 1.7) < 2.4) c.lerp(cGold, .14 * (1 - Math.hypot(x + 1, z - 1.7) / 2.4));
      c.lerp(cDark, smooth(4.2, 10.0, r) * .34);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < SEGS; j++) idx.push(0, 1 + (j + 1) % SEGS, 1 + j);
  for (let i = 1; i < RINGS; i++) {
    const a = 1 + (i - 1) * SEGS, b = 1 + i * SEGS;
    for (let j = 0; j < SEGS; j++) {
      const j2 = (j + 1) % SEGS;
      idx.push(a + j, b + j2, b + j, a + j, a + j2, b + j2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const tex = new THREE.TextureLoader().load('./assets/meadow_ground.webp');
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.1, 2.1); tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, color: 0xfff9e9, roughness: .98, metalness: 0 });
  terrain = new THREE.Mesh(geo, mat); terrain.receiveShadow = true; terrain.renderOrder = -3; scene.add(terrain);
}
makeTerrain();

/* ── lights: warm afternoon sun from the sea, blue skylight and bounce ─────── */
const hemi = new THREE.HemisphereLight(0xfff8e8, 0x4a8978, 1.48); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffefd0, 2.22);
sun.position.set(3.8, 6.3, 4.2); sun.target.position.set(0, .42, 0); scene.add(sun, sun.target);
sun.castShadow = true; sun.shadow.mapSize.set(compactQuality ? 1024 : 2048, compactQuality ? 1024 : 2048);
sun.shadow.camera.left = -1.5; sun.shadow.camera.right = 1.5; sun.shadow.camera.top = 1.65; sun.shadow.camera.bottom = -1.1;
sun.shadow.camera.near = 1.0; sun.shadow.camera.far = 18; sun.shadow.bias = -.00045; sun.shadow.normalBias = .025;
const warmRim = new THREE.DirectionalLight(0xffd9a0, 1.02); warmRim.position.copy(sunDirection).multiplyScalar(10).add(new THREE.Vector3(0, 2.2, 0)); scene.add(warmRim);
const seaFill = new THREE.DirectionalLight(0xa7e4f0, .42); seaFill.position.set(-3.4, 1.7, 3.1); scene.add(seaFill);
// Anime-style lighting: warm peach bounce on skin and a soft leaf-green back kicker.
const faceFill = new THREE.DirectionalLight(0xffd3c1, .24); faceFill.position.set(-2.7, 1.75, 3.6); scene.add(faceFill);
const leafFill = new THREE.DirectionalLight(0xa4f6b4, .18); leafFill.position.set(-1.5, 1.05, -2.8); scene.add(leafFill);

/* ── materials with shared world-space-style wind ─────────────────────────── */
function addWind(material, amplitude, label, staticBend = 0.0) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeU; shader.uniforms.uWindDir = windU; shader.uniforms.uWindStrength = windStrengthU;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      uniform float uTime; uniform vec2 uWindDir; uniform float uWindStrength;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 windIP = vec3(instanceMatrix[3].x, instanceMatrix[3].y, instanceMatrix[3].z);
        #else
          vec3 windIP = vec3(0.0);
        #endif
        float windH = clamp(transformed.y, 0.0, 1.12);
        float windBend = pow(windH, 1.62);
        float windPhase = windIP.x * 1.72 + windIP.z * 1.04;
        float windGust = sin(uTime * 1.55 + windPhase) * .64 + sin(uTime * .67 + windIP.x * .62 - windIP.z * .37 + 1.35) * .36;
        transformed.x += ${amplitude.toFixed(3)} * (uWindDir.x * .15 * uWindStrength + .21 * windGust) * windBend + ${staticBend.toFixed(3)} * windH * windH;
        transformed.z += ${amplitude.toFixed(3)} * (uWindDir.y * .12 * uWindStrength + .13 * windGust) * windBend;`);
  };
  material.customProgramCacheKey = () => 'seaside-wind-' + label;
  return material;
}

function rngFrom(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ── grass: tapered, five-segment living blades, instanced in layered drifts ─ */
function makeGrass() {
  const SEG = 5, pos = [], col = [], idx = [];
  const cRoot = new THREE.Color('#244b30'), cMid = new THREE.Color('#53864a'), cTip = new THREE.Color('#b4c67a'), tmp = new THREE.Color();
  for (let k = 0; k <= SEG; k++) {
    const t = k / SEG, hw = .5 * Math.pow(1 - t, .82) + (t === 1 ? 0 : .015);
    const z = .15 * t * t;
    tmp.copy(cRoot).lerp(cMid, smooth(0, .62, t)).lerp(cTip, smooth(.52, 1.0, t) * .92);
    pos.push(-hw, t, z, hw, t, z); col.push(tmp.r, tmp.g, tmp.b, tmp.r, tmp.g, tmp.b);
  }
  for (let k = 0; k < SEG; k++) { const a = k * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const mat = addWind(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .8, metalness: 0, color: 0xffffff }), 1.0, 'grass', .13);
  const count = compactQuality ? 4700 : 9200;
  const mesh = new THREE.InstancedMesh(geo, mat, count); mesh.frustumCulled = false; mesh.name = 'LivingGrass';
  const dummy = new THREE.Object3D(), tint = new THREE.Color(); let n = 0, guard = 0;
  while (n < count && guard++ < count * 7) {
    let r, a = RND() * Math.PI * 2;
    const zone = RND();
    if (zone < .58) r = Math.sqrt(rand(.47 * .47, 2.12 * 2.12));
    else r = rand(2.12, 4.35);
    let x = Math.cos(a) * r, z = Math.sin(a) * r * .97;
    if (((x / .44) ** 2 + ((z - .075) / .39) ** 2) < 1) continue;
    const backHeight = .68 + .32 * smooth(.5, -3.6, z);
    let h;
    if (r < .92) h = rand(.024, .068);
    else if (r < 1.36) h = rand(.045, .15) * mix(.76, 1.0, smooth(1.06, 1.36, r));
    else if (r < 2.12) h = rand(.13, .335) * mix(.82, 1.12, backHeight);
    else h = rand(.024, .085) * mix(.85, 1.1, smooth(2.1, 3.6, r));
    if (r > 1.68 && r < 2.12 && RND() < .12) h = rand(.35, .47);
    const wide = rand(.010, .023) * (h > .39 ? 1.10 : 1);
    dummy.position.set(x, groundHeight(x, z) - .008, z);
    dummy.rotation.set(rand(-.08, .08) + .08, RND() * Math.PI * 2, rand(-.15, .15)); dummy.scale.set(wide, h, wide * rand(.8, 1.25)); dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    const warm = RND(), sunlit = .76 + RND() * .31;
    if (RND() < .1) tint.setRGB(sunlit * 1.12, sunlit * 1.02, sunlit * .70);
    else if (RND() < .28) tint.setRGB(sunlit * .62, sunlit * .84, sunlit * .82);
    else tint.setRGB(sunlit * (.95 + warm * .14), sunlit * (1.04 + warm * .04), sunlit * (.9 + warm * .08));
    mesh.setColorAt(n, tint); n++;
  }
  mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  return mesh;
}

/* ── botanical builder for original wildflower geometry (no sprites) ───────── */
function newBuilder() { return { p: [], c: [], i: [] }; }
function addVert(b, p, c) { b.p.push(p.x, p.y, p.z); b.c.push(c.r, c.g, c.b); return b.p.length / 3 - 1; }
function addQuad(b, p0, p1, p2, p3, c0, c1, c2, c3) {
  const a = addVert(b, p0, c0), d = addVert(b, p1, c1), e = addVert(b, p2, c2), f = addVert(b, p3, c3);
  b.i.push(a, d, e, a, e, f);
}
function addTri(b, p0, p1, p2, c0, c1 = c0, c2 = c0) {
  const a = addVert(b, p0, c0), d = addVert(b, p1, c1), e = addVert(b, p2, c2); b.i.push(a, d, e);
}
function endBuilder(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setIndex(b.i); g.computeVertexNormals(); return g;
}
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const C = (hex) => new THREE.Color(hex);

function addTube(b, pts, r0, r1, c0, c1, sides = 3) {
  const rings = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    const T = next.clone().sub(prev).normalize(); const U = Math.abs(T.y) > .92 ? V3(1, 0, 0) : V3(0, 1, 0);
    U.cross(T).normalize(); const W = T.clone().cross(U).normalize();
    const t = i / (pts.length - 1), rr = mix(r0, r1, t); const ring = [];
    for (let j = 0; j < sides; j++) { const a = j / sides * Math.PI * 2 + .4; ring.push({ p: pts[i].clone().addScaledVector(U, Math.cos(a) * rr).addScaledVector(W, Math.sin(a) * rr), c: c0.clone().lerp(c1, t) }); }
    rings.push(ring);
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) {
    const k = (j + 1) % sides; addQuad(b, rings[i][j].p, rings[i + 1][j].p, rings[i + 1][k].p, rings[i][k].p, rings[i][j].c, rings[i + 1][j].c, rings[i + 1][k].c, rings[i][k].c);
  }
}

function flowerMark(x, y, z, h, material) {
  return { x, y, z, top: y + h, center: V3(x, y + h * .12, z), radius: h * .27, material };
}

// Curved, slightly cupped, vein-shaded petals – actual little surfaces, not flat discs.
function addPetalWhorl(b, origin, count, length, width, opts = {}) {
  const { offset = 0, cup = .012, tipRise = 0, inner = C('#fff4dc'), outer = C('#fffdf5'), mid = null, vein = null } = opts;
  for (let k = 0; k < count; k++) {
    const th = offset + k / count * Math.PI * 2 + (opts.jitter ? Math.sin(k * 7.1 + offset) * opts.jitter : 0);
    const dx = Math.cos(th), dz = Math.sin(th), tx = -dz, tz = dx;
    const rows = [0, .16, .34, .54, .74, .89, 1.0]; let prev = null;
    for (let q = 0; q < rows.length; q++) {
      const s = rows[q], rr = .004 + length * s, hw = width * .5 * Math.pow(Math.sin(Math.PI * Math.pow(s, .88)), .84) * (opts.round === false ? (1 - s * .36) : 1);
      const y = cup * Math.sin(s * Math.PI * .92) + tipRise * s * s + (opts.twist ? Math.sin(th * 3 + s * 2.1) * opts.twist * s : 0);
      middle = s > .42, _c = inner.clone().lerp(outer, Math.pow(s, 1.1));
      if (mid && s < .5) _c = inner.clone().lerp(mid, s * 2);
      else if (mid) _c = mid.clone().lerp(outer, (s - .5) * 2);
      const lc = _c.clone().multiplyScalar(vein ? .95 : 1);
      if (vein) lc.lerp(vein, .20 * Math.abs(Math.sin(th * 8 + s * 4)) + .06);
      const base = origin.clone().add(V3(dx * rr, y, dz * rr));
      const L = base.clone().add(V3(tx * -hw, 0, tz * -hw)), R = base.clone().add(V3(tx * hw, 0, tz * hw));
      if (prev) addQuad(b, prev.L, prev.R, R, L, prev.lc, prev.rc, lc, lc);
      prev = { L, R, lc, rc: lc };
    }
  }
}
var middle, _c;

function addLeaf(b, start, angle, len, wid, rise, c0, c1, droop = .05) {
  const dx = Math.cos(angle), dz = Math.sin(angle), tx = -dz, tz = dx; let prev = null; const rows = [0, .18, .4, .64, .84, 1];
  for (let q = 0; q < rows.length; q++) {
    const s = rows[q], rr = s * len, hw = wid * .5 * Math.pow(Math.sin(Math.PI * Math.pow(s, .8)), .8);
    const y = rise * Math.sin(s * Math.PI * .72) - droop * s * s;
    const base = start.clone().add(V3(dx * rr, y, dz * rr)); const cc = c0.clone().lerp(c1, s);
    const L = base.clone().add(V3(tx * -hw, 0, tz * -hw)), R = base.clone().add(V3(tx * hw, 0, tz * hw));
    if (prev) addQuad(b, prev.L, prev.R, R, L, prev.c, prev.c, cc, cc);
    prev = { L, R, c: cc };
  }
}

function addFlowerCore(b, center, radius, topY, rim = '#f4b441', middle = '#d88e2e', dark = '#9c571d', segments = 16) {
  const cRim = C(rim), cMid = C(middle), cDark = C(dark);
  for (let j = 0; j < segments; j++) {
    const a = j / segments * Math.PI * 2, a2 = (j + 1) / segments * Math.PI * 2;
    const p0 = V3(center.x + Math.cos(a) * radius, center.y + .009, center.z + Math.sin(a) * radius);
    const p1 = V3(center.x + Math.cos(a2) * radius, center.y + .009, center.z + Math.sin(a2) * radius);
    const top = V3(center.x, center.y + topY, center.z);
    addTri(b, top, p0, p1, cMid.clone().lerp(cDark, .3), cRim.clone().lerp(cMid, .26), cRim.clone().lerp(cMid, .26));
    const p0b = V3(center.x + Math.cos(a) * radius * .68, center.y + .015, center.z + Math.sin(a) * radius * .68);
    const p1b = V3(center.x + Math.cos(a2) * radius * .68, center.y + .015, center.z + Math.sin(a2) * radius * .68);
    addQuad(b, p0, p1, p1b, p0b, cRim.clone().lerp(cMid, .25), cRim.clone().lerp(cMid, .25), cDark.clone().lerp(cMid, .35), cDark.clone().lerp(cMid, .35));
  }
}

function makeFlower(kind) {
  const b = newBuilder();
  const stemCol = [C('#3d6a37'), C('#7e9b51')], leafCol = [C('#356237'), C('#7fa456')];
  const bx = kind === 'lavender' ? .018 : rand(.035, .085), bz = rand(-.04, .025);
  const top = V3(bx, .94, bz);
  addTube(b, [V3(0, 0, 0), V3(bx * .12, .25, bz * .25), V3(bx * .5, .55, bz * .62), top], .0105, .0052, stemCol[0], stemCol[1], 3);
  addLeaf(b, V3(bx * .10, .14, bz * .1), rand(0, 6.28), rand(.15, .21), .035, .075, leafCol[0], leafCol[1]);
  addLeaf(b, V3(bx * .30, .31, bz * .3), rand(0, 6.28), rand(.14, .20), .030, .075, leafCol[0].clone().multiplyScalar(1.06), leafCol[1].clone().multiplyScalar(1.06));
  if (kind === 'buttercup') {
    addPetalWhorl(b, top, 5, .067, .061, { offset: rand(0, 1), cup: .022, tipRise: .012, inner: C('#e7ad22'), mid: C('#ffd64b'), outer: C('#ffe788'), vein: C('#e99a1c') });
    addFlowerCore(b, top, .020, .028, '#ffda59', '#c88824', '#80501b', 12);
  } else if (kind === 'coreopsis') {
    addPetalWhorl(b, top, 9, .082, .037, { offset: rand(0, 1), cup: .013, tipRise: .003, inner: C('#bb5b1d'), mid: C('#ffab32'), outer: C('#ffe05b'), vein: C('#dc791b'), round: false });
    addPetalWhorl(b, top.clone().add(V3(0, .006, 0)), 8, .055, .026, { offset: .31, cup: .010, tipRise: .012, inner: C('#d1701c'), outer: C('#ffc83f'), round: false });
    addFlowerCore(b, top, .022, .025, '#ffb12d', '#92511d', '#59331a', 14);
  } else if (kind === 'lavender') {
    const cols = [C('#66549f'), C('#8c73c4'), C('#bca5e0'), C('#e0cff1')];
    for (let w = 0; w < 11; w++) {
      const u = w / 10, yy = .57 + u * .395, rr = (.043 + .035 * Math.sin(u * Math.PI)) * (1 - u * .25);
      const n = w === 10 ? 4 : 6 + (w % 2);
      for (let j = 0; j < n; j++) {
        const a = j / n * Math.PI * 2 + w * .72, dx = Math.cos(a), dz = Math.sin(a), tx = -dz, tz = dx;
        const ctr = V3(bx * .5 + dx * rr * .65, yy, bz * .6 + dz * rr * .65);
        const len = .038 + .018 * Math.sin(u * Math.PI), wid = .024 + .008 * Math.sin(u * Math.PI);
        const p0 = ctr.clone(), p1 = ctr.clone().add(V3(dx * len * .5 + tx * wid * .5, len * .35, dz * len * .5 + tz * wid * .5));
        const p2 = ctr.clone().add(V3(dx * len, len * .62, dz * len)), p3 = ctr.clone().add(V3(dx * len * .5 - tx * wid * .5, len * .35, dz * len * .5 - tz * wid * .5));
        const ci = cols[0].clone().lerp(cols[2], .15 + u * .62), co = cols[1].clone().lerp(cols[3], .15 + u * .65);
        addQuad(b, p0, p1, p2, p3, ci, co, cols[3].clone(), co);
      }
    }
  } else {
    const white = kind === 'cosmosWhite', pink = kind === 'cosmosPink';
    const p = white
      ? { count: 8, len: rand(.079, .091), wid: .057, inner: C('#f4c99e'), mid: C('#fff8e9'), outer: C('#fffdf7'), vein: C('#f2d9c1') }
      : { count: 8, len: rand(.078, .092), wid: .060, inner: C('#e98394'), mid: C('#ffc1c5'), outer: C('#ffe9e7'), vein: C('#f194ac') };
    addPetalWhorl(b, top, p.count, p.len, p.wid, { ...p, offset: rand(0, .4), cup: .018, tipRise: -.004, jitter: .075, round: false });
    addPetalWhorl(b, top.clone().add(V3(0, .004, 0)), 5, .037, .033, { offset: .48, cup: .022, tipRise: .014, inner: C(white ? '#ffcf5c' : '#f7a635'), outer: C(white ? '#fff1a9' : '#ffd06b') });
    addFlowerCore(b, top, .024, .026, white ? '#f8c64c' : '#f7ad3e', '#d58c24', '#96561c', 16);
  }
  return endBuilder(b);
}

function makePlume(rose = false) {
  const b = newBuilder();
  const stem0 = C('#557647'), stem1 = C(rose ? '#b68e82' : '#c3b27d'); const ax = rand(.09, .16), az = rand(.03, .08);
  const path = []; for (let i = 0; i <= 6; i++) { const t = i / 6; path.push(V3(ax * t * t, t * .94, az * t * t)); }
  addTube(b, path, .010, .0048, stem0, stem1, 3);
  for (let j = 0; j < 3; j++) addLeaf(b, V3(ax * .14 + j * .02, .12 + j * .19, az * .12), j * 2.15 + rand(-.5, .5), rand(.25, .39), .031, .12 - j * .025, C('#466e3e'), C('#9caf6a'), .13);
  const inner = rose ? C('#b46e79') : C('#bf941f'), outer = rose ? C('#ffe1db') : C('#fff1c9'), midc = rose ? C('#f5b4b0') : C('#edd595'), cc = new THREE.Color();
  const strands = 68;
  for (let i = 0; i < strands; i++) {
    const u = i / (strands - 1), row = Math.floor(u * 8), yy = .798 + row * .024 + (i % 3) * .0045, a = i * 2.39996 + .3;
    const crown = Math.sin(Math.PI * clamp((yy - .785) / .235, 0, 1));
    const len = (.047 + .086 * Math.pow(crown, .72)) * (rose ? .88 : 1), dx = Math.cos(a), dz = Math.sin(a), tx = -dz, tz = dx;
    const start = V3(ax * (yy / .94) ** 2, yy, az * (yy / .94) ** 2);
    let prev = null; const rows = [0, .28, .58, .83, 1];
    for (let r = 0; r < rows.length; r++) {
      const s = rows[r], rr = len * s, droop = (rose ? -.01 : .018) * s * s - .05 * s * s * s;
      const wid = .0046 * Math.sin(Math.PI * Math.pow(s, .7)) + .0008, p = start.clone().add(V3(dx * rr, .022 * s + droop, dz * rr));
      const c = inner.clone().lerp(midc, smooth(0, .55, s)).lerp(outer, smooth(.45, 1, s) * .88);
      const L = p.clone().add(V3(tx * wid, 0, tz * wid)), R = p.clone().add(V3(tx * -wid, 0, tz * -wid));
      if (prev) addQuad(b, prev.L, prev.R, R, L, prev.c, prev.c, c, c);
      prev = { L, R, c };
    }
  }
  return endBuilder(b);
}

/* ── seeding the whole garden: layered heights, airy edges, no cut-out look ── */
let flowerMeshes = [];
function makeFlowers() {
  const q = compactQuality ? .56 : 1;
  const field = {
    cosmosWhite: { n: 170, min: .24, max: .51, wide: 1.22 },
    cosmosPink: { n: 130, min: .23, max: .47, wide: 1.22 },
    buttercup: { n: 180, min: .15, max: .32, wide: 1.12 },
    coreopsis: { n: 136, min: .22, max: .43, wide: 1.10 },
    lavender: { n: 78, min: .29, max: .56, wide: 1.0 },
    plumeCream: { n: 0, min: .38, max: .66, wide: 1.0 },
    plumeRose: { n: 0, min: .35, max: .62, wide: .96 },
  };
  let kindIndex = 0;
  for (const [kind, cfg] of Object.entries(field)) {
    const geo = kind.startsWith('plume') ? makePlume(kind === 'plumeRose') : makeFlower(kind);
    const mat = addWind(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: kind === 'buttercup' ? .56 : .72, metalness: 0, color: 0xffffff }), kind.startsWith('plume') ? 1.18 : 1.0, 'flower-' + kind, kind.startsWith('plume') ? .03 : .025);
    const count = Math.round(cfg.n * q); if (count < 1) continue;
    const mesh = new THREE.InstancedMesh(geo, mat, count); mesh.name = 'Wildflower-' + kind; mesh.frustumCulled = false;
    const dummy = new THREE.Object3D(), tint = new THREE.Color(); let n = 0, guard = 0;
    while (n < count && guard++ < count * 14) {
      const rr = RND(); let r, a = RND() * Math.PI * 2;
      const tall = kind.startsWith('plume') || kind === 'lavender';
      if (kind === 'buttercup' && rr >= .67) r = rand(2.14, 4.15);
      else r = tall ? rand(1.42, 1.98) : rand(.55, 2.1);
      let x = Math.cos(a) * r, z = Math.sin(a) * r * .95 + .015;
      if (((x / .455) ** 2 + ((z - .07) / .395) ** 2) < 1) continue;
      if (tall && ((x / 1.23) ** 2 + ((z - .1) / 1.05) ** 2) < 1) continue;
      let s = rand(cfg.min, cfg.max) * (1 + Math.max(0, r - 2.0) * .035);
      if (r < 1.38) s = Math.min(s, mix(.16, .29, smooth(.56, 1.38, r)));
      if (r >= 2.14) s = Math.min(s, .118);
      if (z > .08 && z < 1.85 && Math.abs(x) < .68) s *= .92;
      const y = groundHeight(x, z);
      dummy.position.set(x, y - .006, z); dummy.rotation.set(rand(-.065, .065), RND() * Math.PI * 2, rand(-.07, .07));
      dummy.scale.set(s * cfg.wide, s, s * cfg.wide); dummy.updateMatrix(); mesh.setMatrixAt(n, dummy.matrix);
      const vv = .88 + RND() * .19; tint.setRGB(vv * (1 + rand(-.025, .045)), vv, vv * (1 + rand(-.055, .035))); mesh.setColorAt(n, tint); n++;
    }
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh); flowerMeshes.push({ mesh, kind, count: n }); kindIndex++;
  }
}

/* ── butterflies, pollen and drifting petals bring the air itself to life ──── */
makeGrass();
makeFlowers();

const particles = { pollen: null, pollenData: [], petals: [], textures: [] };

function makePetalTexture(kind) {
  const c = document.createElement('canvas'); c.width = 124; c.height = 152; const x = c.getContext('2d');
  x.translate(62, 76); x.rotate(kind === 2 ? .28 : -.22);
  const g = x.createLinearGradient(-35, 30, 35, -52);
  if (kind === 0) { g.addColorStop(0, '#f6a7ac'); g.addColorStop(.48, '#ffe1da'); g.addColorStop(1, '#fff8e8'); }
  else if (kind === 1) { g.addColorStop(0, '#e78395'); g.addColorStop(.5, '#ffbdbe'); g.addColorStop(1, '#fff0e5'); }
  else if (kind === 2) { g.addColorStop(0, '#e4b34e'); g.addColorStop(.56, '#fff0b4'); g.addColorStop(1, '#fffbe2'); }
  else { g.addColorStop(0, '#e0a6a0'); g.addColorStop(.48, '#ffe7d7'); g.addColorStop(1, '#fffdf2'); }
  x.beginPath(); x.moveTo(0, 55); x.bezierCurveTo(-47, 28, -37, -31, -1, -62); x.bezierCurveTo(32, -35, 39, 19, 0, 55); x.closePath();
  x.fillStyle = g; x.fill();
  x.strokeStyle = 'rgba(255,255,244,.48)'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 46); x.quadraticCurveTo(4, -3, 0, -52); x.stroke();
  x.strokeStyle = 'rgba(177,93,100,.24)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(0, 40); x.quadraticCurveTo(3, -2, 0, -49); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function makeAtmosphere() {
  for (let i = 0; i < 4; i++) particles.textures.push(makePetalTexture(i));
  // Sunlit dust: tiny additive points crossing the whole meadow on the sea wind.
  const dot = document.createElement('canvas'); dot.width = dot.height = 64; const d = dot.getContext('2d');
  const rg = d.createRadialGradient(32, 32, 1, 32, 32, 31); rg.addColorStop(0, 'rgba(255,251,227,.95)'); rg.addColorStop(.2, 'rgba(255,243,203,.75)'); rg.addColorStop(.52, 'rgba(255,231,173,.22)'); rg.addColorStop(1, 'rgba(255,229,170,0)'); d.fillStyle = rg; d.fillRect(0, 0, 64, 64);
  const dt = new THREE.CanvasTexture(dot); dt.colorSpace = THREE.SRGBColorSpace;
  const n = compactQuality ? 76 : 118, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt(RND()) * 3.5, a = RND() * Math.PI * 2;
    const dd = { x: Math.cos(a) * r, y: rand(.09, 1.35), z: Math.sin(a) * r, ph: RND() * 6.28, sp: rand(.05, .16), amp: rand(.035, .12) };
    particles.pollenData.push(dd); arr[i * 3] = dd.x; arr[i * 3 + 1] = dd.y; arr[i * 3 + 2] = dd.z;
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const pm = new THREE.PointsMaterial({ map: dt, color: 0xfff1c8, size: .036, sizeAttenuation: true, transparent: true, opacity: .72, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
  particles.pollen = new THREE.Points(pg, pm); particles.pollen.frustumCulled = false; particles.pollen.renderOrder = 3; scene.add(particles.pollen);
  // A handful of real falling blossoms and a pooled burst supply for the touch reactions.
  for (let i = 0; i < 66; i++) {
    const ambient = i < 14, mat = new THREE.SpriteMaterial({ map: particles.textures[i % 4], transparent: true, opacity: 0, depthWrite: false, alphaTest: .015, fog: true, toneMapped: false });
    const spr = new THREE.Sprite(mat); const scale = ambient ? rand(.022, .044) : rand(.034, .062); spr.scale.set(scale, scale * 1.25, 1); spr.visible = false; spr.renderOrder = 4; scene.add(spr);
    const p = { spr, mat, scale, ambient, active: false, age: 0, life: 0, vx: 0, vy: 0, vz: 0, spin: 0, rot: 0, baseOp: 0, swirl: 0, phase: 0 };
    particles.petals.push(p);
    if (ambient) resetAmbientPetal(p, true);
  }
}
function resetAmbientPetal(p, initial = false) {
  const a = RND() * Math.PI * 2, r = rand(.65, 1.72);
  p.active = true; p.ambient = true; p.age = initial ? RND() * 12 : 0; p.life = rand(11, 17);
  p.spr.position.set(Math.cos(a) * r, rand(.28, 1.15), Math.sin(a) * r);
  p.vx = rand(.035, .095); p.vy = rand(-.055, -.025); p.vz = rand(-.025, .018); p.spin = rand(-1.0, 1.0); p.rot = RND() * 6.28; p.baseOp = rand(.55, .88); p.swirl = rand(.08, .22); p.phase = RND() * 6.28;
  p.spr.visible = true; p.spr.material.rotation = p.rot; p.spr.material.opacity = p.baseOp * smooth(0, 1.2, p.age) * (1 - smooth(p.life - 1.8, p.life, p.age));
}
function burstPetals(x, y, z, count = 22, power = 1) {
  let used = 0;
  for (const p of particles.petals) {
    if (p.ambient || p.active) continue;
    p.active = true; p.age = 0; p.life = rand(2.1, 3.7); p.baseOp = rand(.76, 1.0);
    const a = RND() * Math.PI * 2, spread = Math.sqrt(RND()), speed = rand(.24, .64) * power;
    p.spr.position.set(x + Math.cos(a) * .07 * spread, y + RND() * .035, z + Math.sin(a) * .07 * spread);
    p.vx = Math.cos(a) * speed * (.75 + spread * .5) + .11; p.vz = Math.sin(a) * speed * .66 - .03; p.vy = rand(.3, .88) * power * (.68 + spread * .32);
    p.spin = rand(-3.2, 3.2); p.swirl = rand(.04, .14); p.phase = RND() * 6.28; p.rot = RND() * 6.28;
    p.spr.material.map = particles.textures[Math.floor(RND() * 4)]; p.spr.material.rotation = p.rot; p.spr.material.opacity = 1; p.spr.visible = true;
    used++; if (used >= count) break;
  }
}
function updateAtmosphere(t, dt) {
  if (particles.pollen) {
    const arr = particles.pollen.geometry.attributes.position.array;
    for (let i = 0; i < particles.pollenData.length; i++) {
      const d = particles.pollenData[i], ix = i * 3;
      arr[ix] = d.x + Math.sin(t * .27 + d.ph) * d.amp + .12 * Math.sin(t * .08);
      arr[ix + 1] = d.y + Math.sin(t * d.sp * 6 + d.ph) * .085 + .04 * Math.sin(t * .21 + i);
      arr[ix + 2] = d.z + Math.cos(t * .23 + d.ph * .7) * d.amp;
    }
    particles.pollen.geometry.attributes.position.needsUpdate = true;
    particles.pollen.material.opacity = .59 + .12 * Math.sin(t * .7);
  }
  for (const p of particles.petals) {
    if (!p.active) continue;
    p.age += dt;
    if (p.ambient) {
      const w = Math.sin(t * .72 + p.phase);
      p.spr.position.x += (p.vx + Math.sin(t * .6 + p.phase) * p.swirl * .55) * dt;
      p.spr.position.y += (p.vy + Math.cos(t * .8 + p.phase) * .018) * dt;
      p.spr.position.z += (p.vz + Math.cos(t * .45 + p.phase) * p.swirl * .45) * dt;
      p.rot += (p.spin + w * .8) * dt; p.spr.material.rotation = p.rot + w * .55;
      p.spr.material.opacity = p.baseOp * smooth(0, 1.4, p.age) * (1 - smooth(p.life - 2.0, p.life, p.age));
      if (p.age > p.life || p.spr.position.y < .015 || p.spr.position.x > 4.2) resetAmbientPetal(p);
    } else {
      p.vy -= .48 * dt; p.vx += Math.sin(t * 3.1 + p.phase) * p.swirl * dt; p.vz += Math.cos(t * 2.4 + p.phase) * p.swirl * .7 * dt;
      p.vx *= (1 - .48 * dt); p.vz *= (1 - .52 * dt);
      p.spr.position.x += p.vx * dt; p.spr.position.y += p.vy * dt; p.spr.position.z += p.vz * dt;
      const floor = groundHeight(p.spr.position.x, p.spr.position.z) + .016;
      if (p.spr.position.y < floor) { p.spr.position.y = floor; p.vy *= -.14; p.vx *= .58; p.vz *= .58; }
      p.rot += p.spin * dt; p.spr.material.rotation = p.rot; p.spr.scale.setScalar(p.scale * (1 + .12 * Math.sin(p.age * 4 + p.phase)));
      p.spr.material.opacity = p.baseOp * (1 - smooth(p.life - .8, p.life, p.age)) * smooth(0, .08, p.age);
      if (p.age > p.life) { p.active = false; p.spr.visible = false; }
    }
  }
}

const butterflies = [];
function makeButterflies() {
  const palette = [['#fff1b8', '#f3b654', '#a86e2d'], ['#ffe8d4', '#efaa92', '#a97061'], ['#f7f6e4', '#e7d898', '#a99765']];
  const wingShape = (seed) => {
    const b = newBuilder(), c0 = C(palette[seed][0]), c1 = C(palette[seed][1]), c2 = C(palette[seed][2]);
    const addTriSigned = (x1, y1, x2, y2, x3, y3, cc) => { addTri(b, V3(0, 0, 0), V3(x1, y1, 0), V3(x2, y2, 0), cc, cc, cc); addTri(b, V3(0, 0, 0), V3(x2, y2, 0), V3(x3, y3, 0), cc, cc, cc); };
    addTriSigned(.032, .025, .088, .114, .155, .082, c1);
    addTriSigned(.155, .082, .173, .05, .132, .018, c2);
    addTriSigned(.132, .018, .11, -.012, .045, -.002, c1);
    addTriSigned(.045, -.002, .077, -.06, .042, -.071, c2);
    addTriSigned(.042, -.071, .018, -.052, .012, -.008, c1);
    const g = endBuilder(b); g.deleteAttribute('normal'); return g;
  };
  const bodyMat = new THREE.MeshBasicMaterial({ color: 0x4d3725, toneMapped: false });
  for (let i = 0; i < 4; i++) {
    const group = new THREE.Group(), R = wingShape(i % 3), L = wingShape(i % 3);
    // Mirror the left wing geometry around the hinge so both share a rotation hinge.
    const lp = L.attributes.position; for (let j = 0; j < lp.count; j++) lp.setX(j, -lp.getX(j)); lp.needsUpdate = true;
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: .94, toneMapped: false });
    const rw = new THREE.Mesh(R, mat), lw = new THREE.Mesh(L, mat);
    const body = new THREE.Mesh(new THREE.SphereGeometry(.017, 8, 6), bodyMat); body.scale.set(.62, 2.05, .62); body.rotation.x = Math.PI / 2;
    group.add(rw, lw, body); rw.frustumCulled = false; lw.frustumCulled = false; group.renderOrder = 4;
    const bf = { group, rw, lw, phase: rand(0, 6.28), r: rand(1.12, 1.78), a: rand(0, 6.28), speed: rand(.16, .28), alt: rand(.30, .52), flap: rand(15, 19), scale: rand(.245, .32) };
    group.scale.setScalar(bf.scale); group.visible = i < (compactQuality ? 2 : 4); scene.add(group); butterflies.push(bf);
  }
}
function updateButterflies(t) {
  for (const b of butterflies) {
    const a = b.a + t * b.speed;
    const x = Math.cos(a) * b.r + Math.sin(a * 1.8 + b.phase) * .22;
    const z = Math.sin(a) * b.r * .78 + .12 + Math.cos(a * 1.3) * .18;
    const y = groundHeight(x, z) + b.alt + Math.sin(t * 1.3 + b.phase) * .105 + Math.sin(t * .57 + b.phase) * .06;
    b.group.position.set(x, y, z);
    const dx = -Math.sin(a) * b.r + Math.cos(a * 1.8 + b.phase) * .22 * 1.8;
    const dz = Math.cos(a) * b.r * .78 - Math.sin(a * 1.3) * .18 * 1.3;
    b.group.rotation.y = Math.atan2(dx, dz) * .55;
    const flap = Math.sin(t * b.flap + b.phase) * .95 + .12;
    b.rw.rotation.y = flap; b.lw.rotation.y = -flap; b.lw.rotation.z = 0;
    b.group.rotation.z = Math.sin(t * 1.8 + b.phase) * .12;
  }
}

function makeContactShadow() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.save(); x.translate(128, 128); x.scale(1, .44);
  const g = x.createRadialGradient(0, 0, 16, 0, 0, 125); g.addColorStop(0, 'rgba(14,41,34,.72)'); g.addColorStop(.38, 'rgba(16,45,36,.54)'); g.addColorStop(.68, 'rgba(21,48,37,.23)'); g.addColorStop(1, 'rgba(24,50,36,0)'); x.fillStyle = g; x.fillRect(-128, -256, 256, 512); x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 1.16), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .47, depthWrite: false, toneMapped: false, fog: false }));
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, groundHeight(0, .02) + .011, .015); mesh.renderOrder = 2; scene.add(mesh);
  contactShadow = mesh;
}
/* ── a hand-built honey-rattan lounge chair with soft ivory cushions ───────── */
let loungeChair = null, lapDrape = null;
function roundedFootprint(w, d, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -d / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
function roundedPadGeometry(w, h, d, r, bevel = .03) {
  const geo = new THREE.ExtrudeGeometry(roundedFootprint(w - 2 * bevel, d - 2 * bevel, Math.max(.006, r - bevel)), {
    depth: Math.max(.006, h - 2 * bevel), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 10, steps: 1,
  });
  geo.rotateX(-Math.PI / 2); geo.computeBoundingBox();
  geo.translate(0, -(geo.boundingBox.min.y + geo.boundingBox.max.y) / 2, 0);
  return geo;
}
function makeLoungeChair() {
  const g = new THREE.Group(); g.name = 'HoneyRattanLoungeChair';
  // procedural basket-cane & linen weave textures, original to this gift
  const cc = document.createElement('canvas'); cc.width = cc.height = 256; const cx = cc.getContext('2d');
  cx.fillStyle = '#6e492f'; cx.fillRect(0, 0, 256, 256);
  for (let i = -24; i <= 40; i++) {
    const p = i * 16;
    cx.strokeStyle = i % 2 ? '#a56c42' : '#cf9c67'; cx.lineWidth = 8.5;
    cx.beginPath(); cx.moveTo(p - 280, -24); cx.lineTo(p + 310, 280); cx.stroke();
    cx.strokeStyle = i % 2 ? '#cb9660' : '#a66d43'; cx.lineWidth = 7.0;
    cx.beginPath(); cx.moveTo(p + 280, -24); cx.lineTo(p - 310, 280); cx.stroke();
    cx.strokeStyle = 'rgba(255,217,161,.32)'; cx.lineWidth = 1.6;
    cx.beginPath(); cx.moveTo(p - 279, -24); cx.lineTo(p + 311, 280); cx.stroke();
    cx.beginPath(); cx.moveTo(p + 279, -24); cx.lineTo(p - 311, 280); cx.stroke();
    cx.strokeStyle = 'rgba(71,39,23,.30)'; cx.lineWidth = 1.4; cx.beginPath(); cx.moveTo(p - 280 + 3, -24); cx.lineTo(p + 310 + 3, 280); cx.stroke();
  }
  const caneTex = new THREE.CanvasTexture(cc); caneTex.colorSpace = THREE.SRGBColorSpace; caneTex.wrapS = caneTex.wrapT = THREE.RepeatWrapping; caneTex.repeat.set(1.6, 1.6); caneTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const fc = document.createElement('canvas'); fc.width = fc.height = 256; const fx = fc.getContext('2d');
  fx.fillStyle = '#fff3da'; fx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 3) { fx.strokeStyle = `rgba(${i % 2 ? 255 : 178},${i % 2 ? 250 : 147},${i % 2 ? 230 : 112},.085)`; fx.lineWidth = 1; fx.beginPath(); fx.moveTo(0, i + .5); fx.lineTo(256, i + .5); fx.stroke(); fx.beginPath(); fx.moveTo(i + .5, 0); fx.lineTo(i + .5, 256); fx.stroke(); }
  for (let i = 0; i < 550; i++) { fx.fillStyle = `rgba(174,116,69,${.025 + .035 * RND()})`; fx.fillRect(RND() * 256, RND() * 256, 1.3, 1.3); }
  const fabricTex = new THREE.CanvasTexture(fc); fabricTex.colorSpace = THREE.SRGBColorSpace; fabricTex.wrapS = fabricTex.wrapT = THREE.RepeatWrapping; fabricTex.repeat.set(2.2, 2.2); fabricTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const cane = new THREE.MeshStandardMaterial({ map: caneTex, roughness: .63, metalness: 0, color: 0xffffff, side: THREE.DoubleSide });
  const wood = new THREE.MeshStandardMaterial({ color: 0x99613d, roughness: .52, metalness: 0 });
  const ivory = new THREE.MeshStandardMaterial({ map: fabricTex, color: 0xf6e5c7, roughness: .93, metalness: 0 });
  const seaTrim = new THREE.MeshStandardMaterial({ color: 0x3f837d, roughness: .82 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  // seat: thick linen pad with sea-glass welt, sitting on woven cane base
  // Contact-calibrated seat: the skinned hip/skirt underside bottoms out at y≈.463.
  // The plush cushion is thickened upward from the same base so the seat meets her
  // exactly (no air gap) without moving her feet through the meadow.
  const SEAT_TOP = .463, seatT = .173, seatZ = .045;
  add(roundedPadGeometry(.74, seatT, .68, .12, .036), ivory, 0, SEAT_TOP - seatT / 2, seatZ);
  add(roundedPadGeometry(.752, .025, .692, .127, .007), seaTrim, 0, SEAT_TOP - seatT * .56, seatZ);
  add(roundedPadGeometry(.785, .086, .73, .11, .024), cane, 0, .204 + .043, seatZ);
  // arm pairs with cushioned tops at the height of her resting hands
  const ARM_TOP = .578, armT = .074;
  for (const side of [-1, 1]) {
    const x = side * .293;
    add(roundedPadGeometry(.17, armT, .53, .065, .027), ivory, x, ARM_TOP - armT / 2, .058);
    add(roundedPadGeometry(.178, .022, .538, .069, .006), seaTrim, x, ARM_TOP - .033, .058);
    add(roundedPadGeometry(.156, .047, .54, .048, .018), wood, x, ARM_TOP - armT - .025, .058);
    for (const z of [-.169, .29]) add(roundedPadGeometry(.052, .268, .054, .02, .012), wood, side * .298, .334, z);
    add(new THREE.CylinderGeometry(.015, .015, .49, 10).rotateX(Math.PI / 2), wood, side * .304, .137, .055);
  }
  // four tapered satin-teak legs and low stretchers
  for (const side of [-1, 1]) for (const z of [-.228, .296]) {
    add(new THREE.CylinderGeometry(.028, .037, .213, 14), wood, side * .313, .108, z, z > 0 ? .055 : -.065, 0, side * .055);
    add(new THREE.SphereGeometry(.031, 10, 8), wood, side * .313 - side * .012, .012, z + (z > 0 ? -.012 : .014));
  }
  add(new THREE.CylinderGeometry(.014, .014, .635, 10).rotateZ(Math.PI / 2), wood, 0, .135, .287);
  // tall wrapped-cane shell with generous reclined linen back cushion
  const BC = new THREE.Vector3(0, .765, -.236), backAng = 1.168;
  add(roundedPadGeometry(.79, .058, .776, .178, .024).translate(0, -.07, 0), cane, BC.x, BC.y, BC.z, backAng);
  add(roundedPadGeometry(.695, .112, .665, .098, .037), ivory, BC.x, BC.y, BC.z, backAng);
  add(roundedPadGeometry(.707, .023, .678, .105, .007), seaTrim, BC.x, BC.y, BC.z, backAng);
  // little sea-glass lumbar pillow tucked at her right
  add(roundedPadGeometry(.255, .10, .23, .078, .035), seaTrim, -.188, .478, -.112, .16, .15, -.08);
  for (const side of [-1, 1]) add(roundedPadGeometry(.048, .34, .07, .02, .015), wood, side * .245, .49, -.235, -.40);
  // Rolled back: this extra repair cloth caused trouble on phones. It is not attached;
  // the live model uses its original qipao mesh only.
  {
    const dg = new THREE.Group(); dg.name = 'QipaoSoftShortHem';
    const cols = 41, rows = 30, posD = [], uvD = [], idxD = [];
    for (let j = 0; j < rows; j++) {
      const v = j / (rows - 1);
      for (let i = 0; i < cols; i++) {
        const u = -1 + 2 * i / (cols - 1), au = Math.abs(u), edge = smooth(.78, .995, au), mid = Math.pow(Math.sin(Math.PI * v), .85);
        const halfW = .074 + .038 * mid + .008 * v;
        const x = u * halfW * (1 + .028 * Math.sin(v * 7.1 + u * 1.4));
        const centerY = .700 - .043 * v - .004 * v * v + .003 * Math.sin(u * 7 + v * 2.4) * mid;
        const folds = (.0042 * Math.sin(u * 11 + v * 3.6) + .0021 * Math.sin(u * 21 - v * 5.2)) * mid * Math.pow(au, .45);
        const y = centerY - edge * (.007 + .008 * v) + folds;
        const z = .034 + v * .352 + .013 * Math.sin(u * 7.5 + v * 1.6) * v * v + .005 * Math.sin(u * 13 + v * 3.1) * mid;
        posD.push(x, y, z); uvD.push((u + 1) * .5, v);
      }
    }
    // Winding chosen so the cloth normals face UP toward the sun and camera. The previous
    // order gave downward normals, making the white silk shade grey like a rigid board.
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = j * cols + i; idxD.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); }
    const dgeo = new THREE.BufferGeometry(); dgeo.setAttribute('position', new THREE.Float32BufferAttribute(posD, 3)); dgeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvD, 2)); dgeo.setIndex(idxD); dgeo.computeVertexNormals();
    const dm = new THREE.Mesh(dgeo, new THREE.MeshStandardMaterial({ map: fabricTex, color: 0xfff7ec, roughness: .78, metalness: 0, side: THREE.DoubleSide }));
    dm.castShadow = true; dm.receiveShadow = true; dg.add(dm);
    const redTrim = new THREE.MeshStandardMaterial({ color: 0xd5403c, emissive: 0x54100e, emissiveIntensity: .10, roughness: .62, metalness: 0 });
    for (const edgeI of [0, cols - 1]) { const pts = []; for (let j = 0; j < rows; j++) { const k = (j * cols + edgeI) * 3; pts.push(new THREE.Vector3(posD[k], posD[k + 1] + .0015, posD[k + 2] + .0025)); } const tm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, .0038, 6, false), redTrim); dg.add(tm); }
    const hem = []; for (let i = 0; i < cols; i++) { const k = ((rows - 1) * cols + i) * 3; hem.push(new THREE.Vector3(posD[k], posD[k + 1] + .002, posD[k + 2] + .003)); }
    dg.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hem), 48, .0034, 6, false), redTrim));
    dg.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    lapDrape = dg;
  }
  g.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  loungeChair = g; scene.add(g);
}

makeAtmosphere();
makeButterflies();
makeContactShadow();
makeLoungeChair();

/* ── CC0 photographic botanicals: real scanned coastal wildflowers and grass ─
   Poly Haven (polyhaven.com, CC0). Variants are baked, instanced and given the
   same sea-wind force as the hand-authored meadow so the two layers live as one.
   ──────────────────────────────────────────────────────────────────────────── */
const botanicalStats = { loaded: [], triangles: 0, error: null };
async function loadBotanicalGarden() {
  const gardenDefs = [
    { asset: 'grass_medium_02', amp: 1.45, bright: 1.56, variants: {
      grass_medium_02_a: { n: 88 }, grass_medium_02_b: { n: 72 }, grass_medium_02_c: { n: 66 },
      grass_medium_02_d: { n: 55 }, grass_medium_02_e: { n: 46 },
    } },
    { asset: 'celandine_01', amp: .95, bright: 1.38, variants: {
      celandine_01_a_LOD0: { n: 34 }, celandine_01_b_LOD0: { n: 29 }, celandine_01_e_LOD0: { n: 24 },
    } },
    { asset: 'flower_empodium', amp: 1.0, bright: 1.34, variants: {
      flower_empodium_a_LOD0: { n: 30 }, flower_empodium_b_LOD0: { n: 28 }, flower_empodium_c_LOD0: { n: 26 },
      flower_empodium_d_LOD0: { n: 22 }, flower_empodium_e_LOD0: { n: 22 },
    } },
    { asset: 'flower_gazania', amp: .9, bright: 1.55, variants: {
      flower_gazania_a_LOD0: { n: 23 }, flower_gazania_b_LOD0: { n: 21 }, flower_gazania_c_LOD0: { n: 19 }, flower_gazania_d_LOD0: { n: 13 },
    } },
    { asset: 'flower_ursinia', amp: .92, bright: 1.32, variants: {
      flower_ursinia_c_LOD0: { n: 15 }, flower_ursinia_d_LOD0: { n: 18 }, flower_ursinia_e_LOD0: { n: 19 },
    } },
  ];
  const loader = new GLTFLoader(), rnd = rngFrom(88271);
  const rr = (a, b) => a + (b - a) * rnd();
  const results = await Promise.all(gardenDefs.map(async (def) => ({ def, gltf: await loader.loadAsync('./assets/botanicals/' + def.asset + '/' + def.asset + '_1k.gltf') })));
  for (const { def, gltf } of results) {
    gltf.scene.updateMatrixWorld(true);
    const meshes = {}; gltf.scene.traverse((o) => { if (o.isMesh) meshes[o.name] = o; });
    let anyMat = null;
    for (const o of Object.values(meshes)) { anyMat = o.material; break; }
    if (!anyMat) continue;
    anyMat.transparent = false; anyMat.depthWrite = true; anyMat.alphaTest = Math.max(.4, anyMat.alphaTest || 0); anyMat.side = THREE.DoubleSide;
    anyMat.metalness = 0; anyMat.color.multiplyScalar(def.bright || 1.38); anyMat.needsUpdate = true;
    addWind(anyMat, def.amp, 'real-' + def.asset, 0);
    const grassy = def.asset.startsWith('grass');
    let vi = 0;
    for (const [vname, cfg] of Object.entries(def.variants)) {
      const src = meshes[vname];
      if (!src) { console.warn('botanical variant missing', vname, Object.keys(meshes)); continue; }
      const geo = src.geometry.clone(); geo.applyMatrix4(src.matrixWorld); geo.computeBoundingBox();
      const bb = geo.boundingBox;
      geo.translate(-(bb.min.x + bb.max.x) * .5, -bb.min.y, -(bb.min.z + bb.max.z) * .5);
      geo.computeBoundingBox(); const height = geo.boundingBox.max.y; geo.computeBoundingSphere();
      const count = Math.round(cfg.n * (compactQuality ? .46 : 1));
      const mesh = new THREE.InstancedMesh(geo, anyMat, count); mesh.name = 'Botanical-' + def.asset + '-' + vi; mesh.frustumCulled = false; mesh.castShadow = false;
      const dummy = new THREE.Object3D(), tint = new THREE.Color(); let used = 0, guard = 0;
      while (used < count && guard++ < count * 12) {
        const zone = rnd(); let radius, a = rnd() * Math.PI * 2;
        if (grassy) {
          if (zone < .65) radius = rr(.56, 2.08);
          else if (zone < .82) radius = rr(2.14, 3.42);
          else radius = rr(.72, 1.82);
        } else radius = zone < .22 ? rr(.58, 1.20) : rr(1.10, 2.08);
        const x = Math.cos(a) * radius, z = Math.sin(a) * radius * .96 + .015;
        if (x * x / (.51 * .51) + (z - .07) * (z - .07) / (.285 * .285) < 1) continue;
        if (grassy && ((x / .46) ** 2 + ((z - .07) / .395) ** 2) < 1) continue;
        let wantH;
        if (grassy) {
          if (radius < 1.18) wantH = rr(.075, .15);
          else if (radius < 2.09) wantH = rr(.21, .405) * (radius > 1.55 ? 1.04 : .92);
          else if (radius < 3.43) wantH = rr(.045, .085);
          else wantH = rr(.055, .09);
        } else if (def.asset === 'flower_gazania') {
          wantH = radius < 1.2 ? rr(.085, .14) : rr(.115, .19);
        } else if (def.asset === 'flower_ursinia') {
          wantH = rr(.20, .33);
        } else if (def.asset === 'flower_empodium') {
          wantH = radius < 1.2 ? rr(.16, .235) : rr(.22, .37);
        } else {
          wantH = radius < 1.2 ? rr(.15, .23) : rr(.20, .34);
        }
        const s = wantH / Math.max(height, .02);
        dummy.position.set(x, groundHeight(x, z) - .003, z); dummy.rotation.set(rr(-.035, .035), rnd() * Math.PI * 2, rr(-.055, .055)); dummy.scale.setScalar(s); dummy.updateMatrix();
        mesh.setMatrixAt(used, dummy.matrix);
        const v = rr(.84, 1.06); tint.setRGB(v * rr(.97, 1.06), v * rr(.98, 1.03), v * rr(.86, 1.0)); mesh.setColorAt(used, tint); used++;
      }
      mesh.count = used; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
      const tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
      botanicalStats.loaded.push({ asset: def.asset, variant: vname, count: used, tris: Math.round(tris), totalTriangles: Math.round(tris * used) });
      botanicalStats.triangles += Math.round(tris * used); vi++;
    }
  }
  return botanicalStats;
}

/* ── XiaoChun: load, warm grading, and settle her into a true cross-legged sit */
const PARTS = ['./model/part0.bin', './model/part1.bin', './model/part2.bin', './model/part3.bin'];
const PART_BYTES = [2206851, 2206851, 2206851, 2206851];
let vrm = null, ready = false;
let headRaw = null, lookTarget = null;
let faceMeshes = [], arms = {}, springSets = [], groundBaseY = 0, standBaseY = 0;
let controls = null, homeState = null;
const clock = new THREE.Clock();
const lookSmooth = { x: 0, y: 0 };
const headWorld = new THREE.Vector3();
let eyeRestY = 1.08;
const state = {
  elapsed: 0, breath: 0, blink: 0, waveW: 0, petW: 0, giggleW: 0, sway: 0,
  waveStart: -99, petStart: -99, giggleStart: -99, petSide: 1,
  hasInteracted: false, lastPoke: '', fps: 0, frames: 0, fpsAt: 0,
  freeze: false, frozenT: 7.2, frozenWave: 0, frozenPet: 0, frozenGiggle: 0, frozenBlink: 0,
  pointerX: 0, pointerY: 0, lastPointerMove: -99, lastAutoWave: 0, mode: 'sit', modeStart: 0, lastWalkPetal: 0, walkYaw: 0, focusX: 0, focusZ: 0,
};
let nextAutoWave = 3.0, lastBlinkAt = -99, nextBlinkAt = 1.55, welcomed = false;
const PULSE = (t, start, dur, up, down) => { const a = t - start; if (a <= 0 || a >= dur) return 0; if (a < up) return smooth(0, 1, a / up); if (a > dur - down) return 1 - smooth(0, 1, (a - (dur - down)) / down); return 1; };

const BASE = {
  // Natural lounge-chair sit: thighs together and gently forward, shins hanging
  // relaxed, feet resting on the meadow. No folded/twisted leg chains.
  leftUpperLeg: [-88.06, 4.55, -4.50], rightUpperLeg: [-88.06, -4.55, 4.50],
  leftLowerLeg: [81.89, 3.94, 3.42], rightLowerLeg: [81.89, -3.94, -3.42],
  leftFoot: [-10.27, 1.32, 0.94], rightFoot: [-10.27, -1.32, -0.94],
  leftUpperArm: [0, -8, -64], rightUpperArm: [0, 8, 64],
  leftLowerArm: [0, 0, -18], rightLowerArm: [0, 0, 18],
  leftHand: [0, 0, -6], rightHand: [0, 0, 6],
  leftShoulder: [0, 0, -5], rightShoulder: [0, 0, 5],
  spine: [-2, 0, 0], chest: [-2, 0, 0], neck: [0, 0, 0], head: [-3, 9, 5],
};

function computeSkinnedBounds() {
  vrm.scene.updateMatrixWorld(true);
  const box = new THREE.Box3(); box.makeEmpty(); const b = new THREE.Box3();
  vrm.scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    o.computeBoundingBox(); b.copy(o.boundingBox).applyMatrix4(o.matrixWorld); box.union(b);
  });
  return box;
}
function setMorph(name, v) {
  const val = clamp(v, 0, 1);
  for (const f of faceMeshes) { const i = f.idx[name]; if (i !== undefined) f.mesh.morphTargetInfluences[i] = val; }
}
async function loadModel() {
  progress(10, '海风正在赶来');
  const buffers = new Array(PARTS.length); let done = 0;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // Four independent connections + patient retries: kind to slow seaside mobile networks.
  await Promise.all(PARTS.map(async (part, i) => {
    let lastError = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const r = await fetch(part, { cache: 'force-cache' });
        if (!r.ok) throw new Error('角色分片 ' + i + ' (' + r.status + ')');
        const ab = await r.arrayBuffer();
        if (ab.byteLength !== PART_BYTES[i]) throw new Error('角色分片 ' + i + ' 传输不完整');
        buffers[i] = ab; return;
      } catch (err) { lastError = err; if (attempt < 3) await wait(650 * (attempt + 1)); }
    }
    throw lastError;
  }).map((p, i) => p.then(() => {
    done++; progress(12 + done / PARTS.length * 63, done < 2 ? '海浪在路上' : done < 4 ? '把花朵一朵朵叫醒' : '她就快坐到花间了');
  })));
  let total = buffers.reduce((n, b) => n + b.byteLength, 0), arr = new Uint8Array(total), off = 0;
  for (const b of buffers) { arr.set(new Uint8Array(b), off); off += b.byteLength; }
  const loader = new GLTFLoader(); loader.register((parser) => new VRMLoaderPlugin(parser));
  return await new Promise((resolve, reject) => loader.parse(arr.buffer, '', resolve, reject));
}
function styleCharacter(v) {
  v.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.frustumCulled = false; obj.castShadow = true; obj.receiveShadow = false;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      const nm = (m.name || '').toLowerCase(); let isHair = nm.includes('hair');
      if (!isHair) { let n = obj; for (let k = 0; k < 5 && n; k++, n = n.parent) if ((n.name || '').toLowerCase().includes('hair')) { isHair = true; break; } }
      if (isHair && m.color) {
        m.color.setRGB(.405, .247, .173, THREE.SRGBColorSpace);
        if (m.shadeColorFactor) m.shadeColorFactor.setRGB(.165, .091, .071, THREE.SRGBColorSpace);
        if (m.shadeColor) m.shadeColor.setRGB(.19, .105, .08, THREE.SRGBColorSpace);
        if ('roughness' in m) m.roughness = .50;
        if ('shadingToonyFactor' in m) m.shadingToonyFactor = .76;
        if ('shadingShiftFactor' in m) m.shadingShiftFactor = -.08;
        if (m.parametricRimColorFactor) m.parametricRimColorFactor.setRGB(.055, .028, .016);
        if ('parametricRimFresnelPowerFactor' in m) m.parametricRimFresnelPowerFactor = 3.2;
        if ('parametricRimLiftFactor' in m) m.parametricRimLiftFactor = .12;
        if ('rimLightingMixFactor' in m) m.rimLightingMixFactor = .78;
      } else if (nm.includes('skin') && m.color) {
        m.color.setRGB(.945, .80, .71, THREE.SRGBColorSpace);
        if (m.shadeColorFactor) m.shadeColorFactor.setRGB(.72, .515, .445, THREE.SRGBColorSpace);
        if (m.shadeColor) m.shadeColor.setRGB(.76, .55, .48, THREE.SRGBColorSpace);
        if ('roughness' in m) m.roughness = .64;
        if ('shadingToonyFactor' in m) m.shadingToonyFactor = .74;
        if ('shadingShiftFactor' in m) m.shadingShiftFactor = -.02;
      } else if (nm.includes('iris') && m.color) {
        m.color.multiplyScalar(1.10);
      }
    }
    if (obj.morphTargetDictionary && Object.keys(obj.morphTargetDictionary).some((k) => k.includes('Fcl_EYE_Joy'))) faceMeshes.push({ mesh: obj, idx: obj.morphTargetDictionary });
  });
}
function captureBaseRig() {
  const nb = (n) => vrm.humanoid.getNormalizedBoneNode(n);
  arms = { L: nb('leftUpperArm'), R: nb('rightUpperArm'), LL: nb('leftLowerArm'), RL: nb('rightLowerArm'), LH: nb('leftHand'), RH: nb('rightHand'), LS: nb('leftShoulder'), RS: nb('rightShoulder'), spine: nb('spine'), chest: nb('chest'), neck: nb('neck'), head: nb('head'), LT: nb('leftToes'), RT: nb('rightToes'), LF: nb('leftFoot'), RF: nb('rightFoot'), leftShin: nb('leftLowerLeg'), rightShin: nb('rightLowerLeg') };
  for (const b of Object.values(arms)) if (b) b.rotation.order = 'XYZ';
}
function applyBasePose() {
  const h = vrm.humanoid;
  for (const [name, arr] of Object.entries(BASE)) {
    const b = h.getNormalizedBoneNode(name); if (!b) continue;
    b.rotation.set(arr[0] * DEG, arr[1] * DEG, arr[2] * DEG, 'XYZ');
    if (name === 'chest') b.scale.set(1, 1, 1);
  }
  for (const n of ['leftShoulder', 'rightShoulder', 'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'leftHand', 'rightHand', 'spine', 'neck', 'head']) {
    const b = h.getNormalizedBoneNode(n); if (b) b.scale.set(1, 1, 1);
  }
}
function settlePose(v) {
  headRaw = v.humanoid.getRawBoneNode('head');
  if (headRaw) headRaw.scale.multiply(new THREE.Vector3(.88, .90, 1.0));
  v.scene.position.set(0, 0, 0);
  applyBasePose();
  v.update(0); v.scene.updateMatrixWorld(true);
  if (v.springBoneManager) v.springBoneManager.reset();
  v.update(0); v.scene.updateMatrixWorld(true);
  const bb = computeSkinnedBounds();
  groundBaseY = groundHeight(0, .04) + .002 - bb.min.y;
  v.scene.position.y = groundBaseY;
  // Sit naturally near the front of the seat: knees and shins stay IN FRONT of the
  // cushion edge (z ≈ .385) instead of passing through the upholstery and base.
  v.scene.position.z = .112;
  v.scene.updateMatrixWorld(true);
  // Ground calibration for the upright walking pose (legs in VRM rest position).
  v.scene.position.set(0, 0, 0);
  for (const n of ['leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot']) {
    const b = v.humanoid.getNormalizedBoneNode(n); if (b) b.rotation.set(0, 0, 0, 'XYZ');
  }
  v.update(0); v.scene.updateMatrixWorld(true);
  standBaseY = groundHeight(0, 0) + .004 - computeSkinnedBounds().min.y;
  applyBasePose(); v.scene.position.set(0, groundBaseY, .112); v.update(0); v.scene.updateMatrixWorld(true);
  return { rawMinY: bb.min.y, rawMaxY: bb.max.y, groundShift: groundBaseY, height: bb.max.y - bb.min.y };
}
function tuneSprings(v) {
  if (!v.springBoneManager) return;
  springSets = [];
  let hair = 0, sleeve = 0, skirt = 0;
  for (const joint of v.springBoneManager.joints) {
    const nm = joint.bone.name || '';
    if (nm.includes('Hair')) {
      hair++; joint.settings.dragForce = .195; joint.settings.stiffness = Math.min(joint.settings.stiffness, .50);
      // Every strand gets its own phase and depth weight: tips react more than roots,
      // so a gust travels down the hair instead of rotating the whole head of hair as one.
      const strand = Number((nm.match(/Hair(\d+)/) || [0, 1])[1]) || 1;
      springSets.push({ joint, kind: 'hair', power: .148, baseDrag: joint.settings.dragForce, baseStiff: joint.settings.stiffness, seed: hair * 1.6180339, depth: .48 + Math.min(1, strand / 4) * .62 });
    }
    else if (nm.includes('Sleeve')) {
      sleeve++; joint.settings.dragForce = .185; joint.settings.stiffness = Math.min(joint.settings.stiffness, .275);
      // Sleeve panels: root joints carry the cuff, end joints are freer to billow.
      const depth = nm.includes('end') ? 1 : nm.includes('Tip') ? .88 : .62;
      springSets.push({ joint, kind: 'sleeve', power: .14, baseDrag: joint.settings.dragForce, baseStiff: joint.settings.stiffness, seed: sleeve * 1.37, depth });
    }
    else if (nm.includes('CoatSkirt') || nm.includes('TopsUpperArm')) {
      skirt++; joint.settings.dragForce = .205; joint.settings.stiffness = Math.min(joint.settings.stiffness, .335);
      // Skirt hems are lighter and number of sub-joints per strand gives the drape.
      const depth = nm.includes('end') ? 1 : nm.includes('Side') ? .82 : .68;
      springSets.push({ joint, kind: 'skirt', power: .112, baseDrag: joint.settings.dragForce, baseStiff: joint.settings.stiffness, seed: skirt * 1.29, depth });
    }
  }
  // Fine-silk look for the garment only: a hair-thin outline, plus a very restrained
  // Fresnel sheen that reads as light fabric without making it transparent.
  v.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    for (const m of (Array.isArray(obj.material) ? obj.material : [obj.material])) {
      if (!m || !m.uniforms || !m.name.includes('Tops_01_CLOTH') || m.name.includes('Outline')) continue;
      if (m.uniforms.outlineWidthFactor) m.uniforms.outlineWidthFactor.value *= .70;
      if (m.uniforms.parametricRimColorFactor) m.uniforms.parametricRimColorFactor.value.set(.13, .10, .075);
      if (m.uniforms.rimLightingMixFactor) m.uniforms.rimLightingMixFactor.value = .45;
      if (m.uniforms.parametricRimFresnelPowerFactor) m.uniforms.parametricRimFresnelPowerFactor.value = 5.2;
      if (m.uniforms.parametricRimLiftFactor) m.uniforms.parametricRimLiftFactor.value = .12;
    }
  });
  return { hair, sleeve, skirt };
}
function updateWind(t) {
  const wW = weather.wind, wR = weather.rain;
  const strength = (.84 + .22 * Math.sin(t * .91) + .085 * Math.sin(t * 2.17 + .6)) * (1 + wW * (1.95 + .42 * Math.sin(t * 2.7)) - wR * .10);
  windStrengthU.value = strength;
  const wx = .93 + .065 * Math.sin(t * .48) + wW * (.34 + .22 * Math.sin(t * 1.8)), wz = -.28 + .10 * Math.sin(t * .57 + 1.2) + wW * (.28 + .2 * Math.sin(t * 1.5 + .4));
  windU.value.set(wx, wz).normalize();
  const w = _wind3.set(wx, .045 + .03 * Math.sin(t * 1.15), wz).normalize();
  for (const e of springSets) {
    const s = e.joint.settings;
    // Wind loads the articulated hair/sleeve/skirt chains; drizzle adds damping
    // (heavier, wet fabric settles sooner) without changing any cloth colour.
    if (e.kind === 'hair') {
      // Verlet-style hair strands. With no wind the ONLY force is downward gravity,
      // so hair hangs freely; turbulent airflow is layered in only when weather.wind > 0.
      const sd = e.seed, g1 = Math.sin(t * 2.65 + sd * 1.31), g2 = Math.sin(t * 4.9 + sd * .73);
      const hw = clamp(wW, 0, 1), calm = 1 - hw;
      const tx = hw * (.25 * Math.sin(t * 3.25 + sd * 1.63) + .14 * Math.sin(t * 5.8 + sd * .47));
      const tz = hw * (.19 * Math.cos(t * 2.85 + sd) + .10 * Math.sin(t * 4.6 + sd * 1.47));
      _hairDir.set(w.x * hw + tx, -(calm * .96 + hw * .10) + hw * (.06 * Math.sin(t * 3.6 + sd) - .015), w.z * hw + tz).normalize();
      const gust = 1 + hw * (.23 + .20 * g1 + .10 * g2) - wR * .04;
      s.gravityPower = clamp(e.power * e.depth * (calm * .62 * (1 - wR * .04) + strength * hw * 1.02 * gust + wR * .08), .012, .68);
      s.dragForce = clamp(e.baseDrag * (1 - hw * .15 + wR * .34), .06, .58);
      s.stiffness = clamp(e.baseStiff * (1 + hw * .04 - wR * .06 + .015 * g2), .14, .65);
      s.gravityDir.copy(_hairDir);
    } else {
      // Dedicated cloth dynamics for long sleeves and the qipao skirt panels.
      // Calm = each panel hangs straight down under its own weight. Wind adds
      // low-frequency fabric flutter; drizzle adds mass/damping without recolouring.
      const flow = clamp(wW + wR * .08, 0, 1), sd = e.seed, isSleeve = e.kind === 'sleeve';
      const tf = isSleeve ? 1 : .68, ph = isSleeve ? 1 : 1.27;
      const tx = flow * ((isSleeve ? .18 : .11) * Math.sin(t * 2.15 * tf + sd * ph) + .07 * Math.sin(t * 3.7 * tf + sd * .6));
      const tz = flow * ((isSleeve ? .13 : .085) * Math.cos(t * 1.9 * tf + sd) + .06 * Math.sin(t * 3.2 * tf + sd * 1.4));
      const flutterY = flow * (.06 * Math.sin(t * 2.8 * tf + sd * 1.8) + .035 * Math.sin(t * 4.25 * tf + sd));
      _clothDir.set(w.x * flow + tx, -(1 - flow * .90) + flutterY, w.z * flow + tz).normalize();
      const drive = (isSleeve ? .47 : .55) + strength * flow * (isSleeve ? 1.18 : 1.05);
      const gust = 1 + flow * ((isSleeve ? .17 : .12) * Math.sin(t * (isSleeve ? 2.05 : 1.55) + sd) + .08 * Math.sin(t * 3.15 + sd * .7));
      s.gravityPower = clamp(e.power * e.depth * drive * gust * (1 + wR * .06), .01, .60);
      s.dragForce = clamp(e.baseDrag * (1 - flow * .14 + wR * .32), .06, .60);
      s.stiffness = clamp(e.baseStiff * (1 + flow * .045 - wR * .048), .12, .66);
      s.gravityDir.copy(_clothDir);
    }
  }
}
const _wind3 = new THREE.Vector3(), _hairDir = new THREE.Vector3(), _clothDir = new THREE.Vector3();

function updateCharacter(t, dt) {
  const animT = state.freeze ? state.frozenT : t;
  const waveW = state.freeze ? state.frozenWave : PULSE(t, state.waveStart, 3.65, .48, .70);
  const petW = state.freeze ? state.frozenPet : PULSE(t, state.petStart, 2.8, .46, .72);
  const petEase = petW * petW * (3 - 2 * petW);
  const giggleW = state.freeze ? state.frozenGiggle : PULSE(t, state.giggleStart, 1.55, .18, .55);
  const targetX = state.pointerX, targetY = state.pointerY;
  lookSmooth.x += (targetX - lookSmooth.x) * Math.min(1, dt * 3.2); lookSmooth.y += (targetY - lookSmooth.y) * Math.min(1, dt * 3.2);
  state.waveW = waveW; state.petW = petW; state.giggleW = giggleW;
  const breath = Math.pow(.5 + .5 * Math.sin(animT * 1.62), 1.05);
  state.breath = breath;
  if (!state.freeze) {
    while (t > nextBlinkAt) { lastBlinkAt = nextBlinkAt; nextBlinkAt += RND() < .21 ? rand(.25, .31) : rand(2.6, 5.2); }
  }
  const blink = state.freeze ? state.frozenBlink : Math.pow(Math.sin(Math.PI * clamp((t - lastBlinkAt) / .25, 0, 1)), 1.25);
  state.blink = blink;
  const sway = Math.sin(animT * .54) * .62 + Math.sin(animT * .30 + 1.1) * .38;
  state.sway = sway;
  // When nobody is pointing, her eyes explore the garden on their own: slow gaze
  // saccades, then the head follows a little later. This keeps the face alive.
  const pointerFresh = t - (state.lastPointerMove ?? -99) < 2.2;
  const gazeDX = pointerFresh ? 0 : .27 * Math.sin(t * .37) + .12 * Math.sin(t * .83 + .6);
  const gazeDY = pointerFresh ? 0 : .11 * Math.sin(t * .49 + .4) + .055 * Math.sin(t * .93);
  const pX = clamp(lookSmooth.x + gazeDX, -1, 1), pY = clamp(lookSmooth.y + gazeDY, -1, 1);
  const wavePhase = (animT - state.waveStart) * Math.PI * 2 * 1.2;
  const petPhase = (animT - state.petStart) * Math.PI * 2 * 1.7;
  const b = breath, idle = 1 - .35 * petW;

  // Core breathing: rib-cage widens and lifts, collar-bones rise, arms follow softly.
  arms.spine.rotation.set((-4.7 + 1.85 * b * idle + 2.0 * giggleW * Math.sin(t * 12) + petEase * 1.8) * DEG, (pX * 1.2) * DEG, (1.0 * sway + 2.0 * waveW + 1.1 * petEase * Math.sin(t * 2.1)) * DEG);
  arms.chest.rotation.set((-3.8 + 1.15 * b * idle + petEase * 1.0) * DEG, (.55 * sway) * DEG, (.62 * sway + 1.10 * waveW + .75 * petEase * Math.sin(t * 2.0 + .4)) * DEG);
  arms.chest.scale.set(1 + .033 * b * idle, 1 + .005 * b, 1 + .040 * b * idle);
  arms.neck.rotation.set((2.75 + .6 * b + 1.0 * sway) * DEG, (.32 * pX + .035 * Math.sin(t * .44)) * DEG, (.8 * sway + .5 * pX + 1.0 * petEase * Math.sin(t * 2.0)) * DEG);

  // Head: an unhurried, curious drift, leaning into the wind and toward the pointer.
  let headX = 3.15 + .95 * b - pY * 2.9 + .85 * Math.sin(t * .55 + .5) + .40 * Math.sin(t * .97);
  let headY = 9 + .015 * sway + pX * 8.4 + 4.7 * Math.sin(t * .44 + .3) + 2.4 * Math.sin(t * .73 + 1.1);
  let headZ = 5 + 3.2 * sway + pX * 2.2 + 1.55 * Math.sin(t * .38 + .2);
  headX += waveW * 1.8 + petEase * (3.8 + .9 * Math.sin(t * 3.1)) + giggleW * 2.6 * Math.sin(t * 12 + .5);
  headY += -7.8 * waveW - 2.2 * petEase * state.petSide;
  headZ += 6.5 * waveW + 6.2 * petEase * state.petSide * (.90 + .10 * Math.cos(t * 2.2));
  arms.head.rotation.set(headX * DEG, headY * DEG, headZ * DEG);

  // Shoulders / arms: a breath-led idle, then a living hello wave beside her face.
  arms.LS.rotation.set((.7 * sway) * DEG, (.35 * Math.sin(t * .41 + .3)) * DEG, (-5 + 2.75 * b + .62 * sway + .8 * Math.sin(t * .42 + .2) - .2 * waveW) * DEG);
  arms.RS.rotation.set((-.65 * sway) * DEG, (-.35 * Math.sin(t * .44 + .8)) * DEG, (5 - 2.75 * b - .52 * sway - .7 * Math.sin(t * .46 + .5)) * DEG);
  arms.L.rotation.set((1.3 * sway + .45 * Math.sin(t * .52 + .4)) * DEG, (-8 + 1.5 * b + 2.1 * Math.sin(t * .48) + .7 * Math.sin(t * .89 + .5)) * DEG, (-64 + 1.95 * b + 2.25 * Math.sin(t * .63 + .7) + .8 * Math.sin(t * 1.13 + .2) + .4 * waveW) * DEG);
  arms.LL.rotation.set((1.45 * Math.sin(t * .66 + .6) + .35 * Math.sin(t * 1.21 + .2)) * DEG, (.5 * Math.sin(t * .39 + .7)) * DEG, (-18 - 1.75 * b + 2.15 * Math.sin(t * .71 + .5) + .55 * Math.sin(t * 1.07 + .3)) * DEG);
  arms.LH.rotation.set((.55 * Math.sin(t * .53 + .3)) * DEG, (.4 * Math.sin(t * .91 + .8)) * DEG, (-6 + 3.8 * Math.sin(t * .73 + .8) + 2.0 * Math.sin(t * 1.13 + .35)) * DEG);
  const rBaseZ = 64 - 2.0 * b - 2.2 * Math.sin(t * .60 + .4) + .65 * Math.sin(t * .91 + .5);
  const rUpperY = 8 - 1.8 * Math.sin(t * .48 + .2) + .55 * Math.sin(t * .82 + .65);
  arms.R.rotation.set((-1.35 * sway * (1 - waveW) + .4 * Math.sin(t * .57 + 1.2) * (1 - waveW) + (-2.2) * waveW) * DEG, mix(rUpperY, 2.5 + 2.0 * Math.sin(wavePhase * .5 + .1), waveW) * DEG, mix(rBaseZ, -28 + 2.25 * Math.sin(wavePhase + .45), waveW) * DEG);
  arms.RL.rotation.set((mix(.75 * Math.sin(t * .67 + 1) + .3 * Math.sin(t * .36 + .4), -1.0, waveW)) * DEG, mix(.4 * Math.sin(t * .52 + 1.4), 1.8, waveW) * DEG, mix(18 + 1.65 * b + 2.25 * Math.sin(t * .75 + .9) + .55 * Math.sin(t * .43 + .3), -46 + 19.5 * Math.sin(wavePhase + .24), waveW) * DEG);
  arms.RH.rotation.set((.5 * Math.sin(t * .61 + .7)) * DEG, mix(.4 * Math.sin(t * .85 + 1.2), -3.5, waveW) * DEG, mix(6 + 4.0 * Math.sin(t * .79 + 1.4) + 1.7 * Math.sin(t * 1.21 + .2), -3 + 26.5 * Math.sin(wavePhase - .32), waveW) * DEG);
  // 灵动的手：安静时腕尖像在数花瓣，每隔几秒双前臂会轻轻浮起、翻腕、再落回去。
  // All of this is layered on top of the breathing sway and never overrides the wave.
  const handLift = Math.pow(.5 + .5 * Math.sin(animT * .54 + .4), 2.2);
  const handTrill = Math.sin(animT * 1.72 + .2) * handLift;
  const handFree = (1 - waveW);
  arms.L.rotation.z += handLift * 5.5 * (1 - waveW * .65) * DEG;
  arms.LL.rotation.z += (handLift * 7.5 + handTrill * 1.8) * (1 - waveW * .65) * DEG;
  arms.LH.rotation.x += (handTrill * 5.5 + handLift * 2.4) * (1 - waveW * .65) * DEG;
  arms.LH.rotation.y += handTrill * 4.2 * (1 - waveW * .65) * DEG;
  arms.R.rotation.z -= handLift * 5.5 * handFree * DEG;
  arms.RL.rotation.z -= (handLift * 7.5 + Math.sin(animT * 1.72 + 1.0) * handLift * 1.8) * handFree * DEG;
  arms.RH.rotation.x += (Math.sin(animT * 1.72 + 1.0) * 5.5 * handLift + handLift * 2.4) * handFree * DEG;
  arms.RH.rotation.y += Math.sin(animT * 1.72 + 1.0) * 4.2 * handLift * handFree * DEG;
  // Relaxed ankle/toe micro-motion keeps her from looking frozen between waves.
  if (arms.LT && arms.RT) {
    const tapL = Math.pow(Math.max(0, Math.sin(animT * 1.55)), 6), tapR = Math.pow(Math.max(0, Math.sin(animT * 1.55 + 2.1)), 6);
    arms.LT.rotation.set(((1.6 * Math.sin(animT * .83)) - 2.8 * tapL) * DEG, 0, (1.2 * Math.sin(animT * .71)) * DEG, 'XYZ');
    arms.RT.rotation.set(((-1.5 * Math.sin(animT * .77 + .6)) - 2.6 * tapR) * DEG, 0, (-1.0 * Math.sin(animT * .67 + .4)) * DEG, 'XYZ');
  }
  // 活泼的脚：小腿像坐在高脚椅上一样轻轻前后晃，两只脚错开节奏地抬跟、
  // 点地、脚尖打拍子；全部是小角度，鞋跟着地，不会掉下椅子。
  if (arms.LF && arms.RF && arms.leftShin && arms.rightShin) {
    const swingL = 1.65 * Math.sin(animT * .86 + .15) + .55 * Math.sin(animT * 1.37 + .6);
    const swingR = 1.65 * Math.sin(animT * .86 + 2.25) + .55 * Math.sin(animT * 1.37 + 2.5);
    arms.leftShin.rotation.set((BASE.leftLowerLeg[0] + swingL) * DEG, BASE.leftLowerLeg[1] * DEG, BASE.leftLowerLeg[2] * DEG, 'XYZ');
    arms.rightShin.rotation.set((BASE.rightLowerLeg[0] + swingR) * DEG, BASE.rightLowerLeg[1] * DEG, BASE.rightLowerLeg[2] * DEG, 'XYZ');
    const bounceL = Math.pow(Math.max(0, Math.sin(animT * .92 + .2)), 3);
    const bounceR = Math.pow(Math.max(0, Math.sin(animT * .92 + 2.5)), 3);
    arms.LF.rotation.set((BASE.leftFoot[0] + 4.8 * bounceL + 1.3 * Math.sin(animT * .74 + .2)) * DEG, (BASE.leftFoot[1] + 1.9 * Math.sin(animT * .63 + .5)) * DEG, (BASE.leftFoot[2] + 1.2 * Math.sin(animT * .52 + .4)) * DEG, 'XYZ');
    arms.RF.rotation.set((BASE.rightFoot[0] + 4.8 * bounceR + 1.3 * Math.sin(animT * .74 + 2.4)) * DEG, (BASE.rightFoot[1] + 1.9 * Math.sin(animT * .63 + 2.7)) * DEG, (BASE.rightFoot[2] + 1.2 * Math.sin(animT * .52 + 2.1)) * DEG, 'XYZ');
  }
  if (petW > .001) {
    // She hugs the affection with a tiny shoulder lift and a contented wiggle.
    arms.LS.rotation.z += 1.4 * petEase * DEG; arms.RS.rotation.z -= 1.4 * petEase * DEG;
    arms.L.rotation.z += 1.4 * petEase * DEG; arms.R.rotation.z -= 1.4 * petEase * DEG;
  }
  if (giggleW > .001) {
    arms.LS.rotation.z += 2.0 * giggleW * Math.abs(Math.sin(t * 12)) * DEG; arms.RS.rotation.z -= 2.0 * giggleW * Math.abs(Math.sin(t * 12)) * DEG;
  }
  // Weather reactions: in a gust she leans into the wind and lifts a sleeve;
  // in rain she raises her long right sleeve like a little canopy and ducks her head.
  const stormW = weather.wind, stormR = weather.rain;
  if (stormW > .001) {
    arms.spine.rotation.z += stormW * (2.5 + 1.25 * Math.sin(t * 1.6)) * DEG;
    arms.chest.rotation.z += stormW * (1.5 + .8 * Math.sin(t * 1.5 + .3)) * DEG;
    arms.LS.rotation.z += stormW * 2.9 * DEG; arms.RS.rotation.z -= stormW * 2.6 * DEG;
    arms.L.rotation.z = mix(arms.L.rotation.z, -43 * DEG, stormW * .72);
    arms.LL.rotation.z = mix(arms.LL.rotation.z, -44 * DEG, stormW * .58);
    arms.head.rotation.z += stormW * (4.2 + 2.1 * Math.sin(t * 1.7)) * DEG;
    arms.head.rotation.x += stormW * (-2.8 + 1.4 * Math.sin(t * 1.35)) * DEG;
  }
  if (stormR > .001) {
    arms.spine.rotation.x += stormR * (3.7 + .6 * Math.sin(t * 1.45)) * DEG;
    arms.chest.rotation.x += stormR * 2.0 * DEG;
    arms.LS.rotation.z += stormR * 4.3 * DEG; arms.RS.rotation.z -= stormR * 4.3 * DEG;
    // right arm lifts, the wide red sleeve becomes a tiny roof against the drizzle
    arms.R.rotation.x = mix(arms.R.rotation.x, -7 * DEG, stormR);
    arms.R.rotation.y = mix(arms.R.rotation.y, -3 * DEG, stormR);
    arms.R.rotation.z = mix(arms.R.rotation.z, -43 * DEG, stormR);
    arms.RL.rotation.x = mix(arms.RL.rotation.x, -5 * DEG, stormR);
    arms.RL.rotation.y = mix(arms.RL.rotation.y, 0, stormR);
    arms.RL.rotation.z = mix(arms.RL.rotation.z, -68 * DEG, stormR);
    arms.RH.rotation.z = mix(arms.RH.rotation.z, -10 * DEG, stormR);
    // left hand tucks closer to her chest
    arms.L.rotation.x = mix(arms.L.rotation.x, -8 * DEG, stormR);
    arms.L.rotation.y = mix(arms.L.rotation.y, -24 * DEG, stormR);
    arms.L.rotation.z = mix(arms.L.rotation.z, -50 * DEG, stormR);
    arms.LL.rotation.y = mix(arms.LL.rotation.y, -24 * DEG, stormR);
    arms.LL.rotation.z = mix(arms.LL.rotation.z, -68 * DEG, stormR);
    arms.LH.rotation.z = mix(arms.LH.rotation.z, -14 * DEG, stormR);
    arms.head.rotation.x += stormR * (4.6 + .7 * Math.sin(t * 1.5)) * DEG;
    arms.head.rotation.z += stormR * (3.4 + .8 * Math.sin(t * 1.5)) * DEG;
    arms.head.rotation.y += stormR * -3.8 * DEG;
  }
  // Wind is a real force on the VRM spring-bone hair, sleeves and skirt.
  updateWind(t);
  if (lookTarget) lookTarget.position.set(clamp(pX, -1, 1) * 1.05, eyeRestY - .012 + clamp(pY, -1, 1) * .42, 1.9);
  vrm.update(dt);

  // Expressions are set after VRM.update so its expression manager can't erase the soft smile or blink.
  // Slow, asymmetric micro-expressions: a soft smile that comes and goes, tiny
  // eyebrow lifts while she looks around, and a brief wider-eyed "oh, pretty!"
  // when she spots something in the garden. All amplitudes stay deliberately low.
  const softSmile = .5 + .5 * Math.sin(t * .34 + .8);
  const wonder = Math.pow(.5 + .5 * Math.sin(t * .27 + 1.7), 4);
  const eyeClose = clamp(blink * .965 + stormR * .055 + stormW * .025, 0, 1);
  const joy = clamp((.09 + .075 * softSmile + .05 * wonder + .25 * waveW + .44 * petW + .24 * giggleW + .12 * stormW - .04 * stormR) * (1 - blink * .52), 0, 1);
  setMorph('Fcl_EYE_Close', eyeClose);
  setMorph('Fcl_EYE_Joy', joy);
  setMorph('Fcl_EYE_Spread', clamp((.035 + .085 * wonder) * (1 - blink), 0, .2));
  setMorph('Fcl_MTH_Fun', clamp(.245 + .065 * softSmile + .05 * wonder + .055 * b + .065 * sway - .17 * waveW - .16 * petW, 0, 1));
  setMorph('Fcl_MTH_Joy', clamp(.075 * softSmile + .03 * wonder + .40 * waveW + .48 * petW + .23 * giggleW, 0, 1));
  setMorph('Fcl_MTH_Up', clamp(.135 + .03 * softSmile + .045 * b + .05 * waveW, 0, 1));
  setMorph('Fcl_BRW_Joy', clamp(.125 + .04 * softSmile + .07 * wonder + .045 * b + .10 * waveW + .16 * petW + .08 * giggleW, 0, 1));
  setMorph('Fcl_BRW_Fun', clamp(.025 + .045 * softSmile + .03 * wonder, 0, .14));
}

/* ── her favourite part: wandering, skipping and playing among the flowers ─ */
const WALK_FOR = 15.0, REST_FOR = 4.2;
function walkXZ(u) {
  // A cheerful full circle through the flowers in front of the chair, starting and
  // ending facing the camera. Radius .50 keeps her clear of the chair on every frame.
  const th = Math.PI * 2 * clamp(u, 0, 1), R = .50;
  return [R * (1 - Math.cos(th)), .58 + R * Math.sin(th)];
}
function updateActiveCharacter(t, dt, forcedU = null) {
  const u = forcedU === null ? (state.freeze && state.frozenU !== undefined ? clamp(state.frozenU, 0, 1) : clamp((t - state.modeStart) / WALK_FOR, 0, 1)) : forcedU;
  const [px, pz] = walkXZ(u), [qx, qz] = walkXZ(Math.min(1, u + .004));
  let rawYaw = Math.atan2(-(qx - px), qz - pz);
  if (!isFinite(rawYaw)) rawYaw = state.walkYaw || 0;
  if (forcedU === null) { const dy = Math.atan2(Math.sin(rawYaw - state.walkYaw), Math.cos(rawYaw - state.walkYaw)); state.walkYaw += dy; }
  const env = smooth(0, .07, u) * (1 - smooth(.93, 1, u));
  const phase = u * Math.PI * 2 * 10;
  const skip = smooth(.28, .38, u) * (1 - smooth(.56, .66, u));
  const breath = Math.pow(.5 + .5 * Math.sin(t * 1.62), 1.05);
  const b = breath, idle = 1;
  const waveW = PULSE(t, state.waveStart, 3.65, .48, .70);
  const petW = PULSE(t, state.petStart, 2.8, .46, .72), petEase = petW * petW * (3 - 2 * petW);
  const giggleW = PULSE(t, state.giggleStart, 1.55, .18, .55);
  state.waveW = waveW; state.petW = petW; state.giggleW = giggleW; state.breath = breath;
  if (!state.freeze) while (t > nextBlinkAt) { lastBlinkAt = nextBlinkAt; nextBlinkAt += RND() < .21 ? rand(.25, .31) : rand(2.6, 5.2); }
  const blink = state.freeze ? state.frozenBlink : Math.pow(Math.sin(Math.PI * clamp((t - lastBlinkAt) / .25, 0, 1)), 1.25);
  state.blink = blink;
  lookSmooth.x += (state.pointerX - lookSmooth.x) * Math.min(1, dt * 3.2); lookSmooth.y += (state.pointerY - lookSmooth.y) * Math.min(1, dt * 3.2);
  const pX = lookSmooth.x, pY = lookSmooth.y, nb = (n) => vrm.humanoid.getNormalizedBoneNode(n);
  // lively little stroll: alternating steps, springy knees, skipping and curious turns
  const s = Math.sin(phase), c = Math.cos(phase), amp = env * (1 + skip * .18);
  const L = nb('leftUpperLeg'), R = nb('rightUpperLeg'), LL = nb('leftLowerLeg'), RL = nb('rightLowerLeg'), LF = nb('leftFoot'), RF = nb('rightFoot');
  L.rotation.set(-.42 * amp * s, 0, -.025 - .022 * skip, 'XYZ');
  R.rotation.set(.42 * amp * s, 0, .025 + .022 * skip, 'XYZ');
  LL.rotation.set((.58 * amp * Math.pow(Math.max(0, Math.sin(phase + .55)), 1.25) + .04), 0, 0, 'XYZ');
  RL.rotation.set((.58 * amp * Math.pow(Math.max(0, Math.sin(phase + Math.PI + .55)), 1.25) + .04), 0, 0, 'XYZ');
  LF.rotation.set(-L.rotation.x - LL.rotation.x * .58, 0, 0, 'XYZ');
  RF.rotation.set(-R.rotation.x - RL.rotation.x * .58, 0, 0, 'XYZ');
  const armSwing = env * (1 + skip * .28);
  arms.spine.rotation.set((1.8 + 1.8 * b + skip * 2.2 + .8 * Math.sin(phase * 2)) * DEG, (.055 * s * env) * DEG, ((.055 * s * env) + 2.0 * waveW + 1.1 * petEase * Math.sin(t * 2.1)) * DEG);
  arms.chest.rotation.set((1.0 + 1.1 * b + skip * 1.2) * DEG, (-.045 * s * env) * DEG, ((.035 * s * env) + 1.1 * waveW + .75 * petEase * Math.sin(t * 2.0 + .4)) * DEG);
  arms.chest.scale.set(1 + .033 * b, 1 + .005 * b, 1 + .040 * b);
  arms.neck.rotation.set((-1.8 + .7 * b + .9 * Math.sin(phase * 2 + .4)) * DEG, (.38 * pX + .035 * Math.sin(t * .44)) * DEG, ((.75 * Math.sin(phase)) + .6 * pX + 1.0 * petEase * Math.sin(t * 2.0)) * DEG);
  const headX = 2.2 + .8 * b + 1.4 * Math.sin(phase * 2 + .2) + skip * 4.0 - pY * 2.9 + .8 * Math.sin(t * .55) + waveW * 1.5 + petEase * (3.8 + .9 * Math.sin(t * 3.1)) + giggleW * 2.6 * Math.sin(t * 12);
  const headY = 6 + .015 * s * env + pX * 8.4 + 5.2 * Math.sin(t * .44 + .3) + 2.4 * Math.sin(t * .73 + 1.1) + Math.sin(phase * .5) * 2.5 - 7.8 * waveW - 2.2 * petEase * state.petSide;
  const headZ = 4 + 3.4 * Math.sin(phase) + pX * 2.2 + 1.5 * Math.sin(t * .38) + 6.5 * waveW + 6.2 * petEase * state.petSide;
  arms.head.rotation.set(headX * DEG, headY * DEG, headZ * DEG);
  arms.LS.rotation.set(0, 0, (-5 + 2.75 * b + .6 * Math.sin(phase) - skip * 7) * DEG);
  arms.RS.rotation.set(0, 0, (5 - 2.75 * b - .6 * Math.sin(phase) + skip * 7) * DEG);
  arms.L.rotation.set(((env * .48 + skip * .5) * s + .25 * petW * Math.sin(t * 5)) * DEG, (-8 + 2.4 * Math.sin(phase)) * DEG, (-66 + 1.9 * b - skip * 18 - 2.6 * Math.sin(phase * 2) * env) * DEG);
  arms.LL.rotation.set((.22 * s * env - .06) * DEG, 0, (-20 - 1.3 * b - skip * 15 + 1.8 * Math.sin(phase + .5) * env) * DEG);
  arms.LH.rotation.set(0, 0, (-6 + 3.5 * Math.sin(phase) * env) * DEG);
  const rBaseZ = 66 - 1.8 * b - skip * 16 - 2.8 * Math.sin(phase * 2) * env;
  arms.R.rotation.set(((env * .48 + skip * .5) * -s + .25 * petW * Math.sin(t * 5)) * (1 - waveW) * DEG + (-2.2 * waveW) * DEG, mix(8 - 2.4 * Math.sin(phase), 2.5 + 2.0 * Math.sin(t * 7.5), waveW) * DEG, mix(rBaseZ, -28 + 2.25 * Math.sin(t * 7.54 + .45), waveW) * DEG);
  arms.RL.rotation.set(mix(-.22 * s * env + .06, -1.0, waveW) * DEG, mix(0, 1.8, waveW) * DEG, mix(20 + 1.4 * b + skip * 14 - 1.8 * Math.sin(phase + .5) * env, -46 + 19.5 * Math.sin(t * 7.54 + .24), waveW) * DEG);
  arms.RH.rotation.set(0, mix(0, -3.5, waveW) * DEG, mix(6 - 3.5 * Math.sin(phase) * env, -3 + 26.5 * Math.sin(t * 7.54 - .32), waveW) * DEG);
  const gy = standBaseY + (groundHeight(px, pz) - groundHeight(0, 0)) + env * (.012 * Math.abs(c) + skip * .034 * Math.abs(Math.sin(phase * 2)));
  vrm.scene.position.set(px, gy, pz);
  vrm.scene.rotation.y = forcedU === null ? state.walkYaw : rawYaw * .85;
  updateWind(t); if (lookTarget) lookTarget.position.set(clamp(pX, -1, 1) * 1.05, eyeRestY - .012 + clamp(pY, -1, 1) * .42, 1.9);
  vrm.update(dt);
  const joy = clamp((.12 + .25 * waveW + .44 * petW + .24 * giggleW + .12 * skip) * (1 - blink * .52), 0, 1);
  setMorph('Fcl_EYE_Close', blink * .965); setMorph('Fcl_EYE_Joy', joy);
  setMorph('Fcl_MTH_Fun', clamp(.32 + .045 * b + .06 * Math.sin(phase) * env - .17 * waveW - .16 * petW + .05 * skip, 0, 1));
  setMorph('Fcl_MTH_Joy', clamp(.40 * waveW + .48 * petW + .23 * giggleW + .08 * skip, 0, 1));
  setMorph('Fcl_MTH_Up', clamp(.16 + .035 * b + .05 * waveW, 0, 1));
  setMorph('Fcl_BRW_Joy', clamp(.16 + .045 * b + .10 * waveW + .16 * petW + .08 * giggleW, 0, 1));
  if (forcedU === null && t - state.lastWalkPetal > 1.65) {
    state.lastWalkPetal = t; burstPetals(px + Math.cos(phase) * .1, gy + .62 + RND() * .18, pz + .06, 5, .56);
  }
}

/* ── free camera, audio, touch responses and little spoken-daydream lines ─── */
function computeHome() {
  const aspect = innerWidth / innerHeight;
  const halfV = Math.tan(camera.fov * Math.PI / 360);
  let dist = aspect < .72 ? clamp(.58 / (halfV * aspect), 3.25, 4.27) : 3.35;
  const target = new THREE.Vector3(.02, .60, 0.0);
  const dir = new THREE.Vector3(aspect < .72 ? -.062 : aspect < 1.05 ? .025 : .095, .205, 1).normalize();
  return { pos: target.clone().addScaledVector(dir, dist), target, dist };
}
function setupControls() {
  homeState = computeHome(); camera.position.copy(homeState.pos);
  controls = new OrbitControls(camera, canvas);
  controls.target.copy(homeState.target);
  controls.enableDamping = true; controls.dampingFactor = .075; controls.enablePan = false;
  controls.rotateSpeed = .74; controls.zoomSpeed = .78;
  controls.minDistance = 1.16; controls.maxDistance = 4.75;
  controls.minPolarAngle = THREE.MathUtils.degToRad(36);
  controls.maxPolarAngle = THREE.MathUtils.degToRad(88);
  controls.autoRotate = !reduceMotion; controls.autoRotateSpeed = .48;
  controls.update();
}
setupControls();

const bgm = $('#bgm'), musicBtn = $('#musicBtn'), musicLabel = musicBtn.querySelector('.mlabel');
bgm.volume = .62;
function musicUI(on) {
  musicBtn.classList.toggle('on', on); musicBtn.classList.remove('need');
  musicBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  musicLabel.textContent = on ? '云端飞 · 播放中' : '听《云端飞》';
}
async function playMusic() {
  try { await bgm.play(); musicUI(true); }
  catch (e) { musicUI(false); musicBtn.classList.add('need'); }
}
musicBtn.addEventListener('click', () => { if (bgm.paused) playMusic(); else bgm.pause(); });
bgm.addEventListener('play', () => musicUI(true));
bgm.addEventListener('pause', () => musicUI(false));

const speech = $('#speech'), speechText = $('#speechText'), gestureHint = $('#gestureHint');
let speechTimer = 0, resumeTimer = 0, hintTimer = 0;
const petLines = [
  '嘿嘿，好舒服呀～', '再摸一下下嘛…', '今天的风，是甜的。', '唔…像被云朵轻轻碰了一下。',
  '好乖好乖，我都不好意思了。', '你的手心暖暖的，我记住啦。', '摸头的话…可以再多一点点。', '嘿嘿，开心都从眼睛里跑出来啦。',
  '头发会被你揉乱的呀，不过没关系。', '这样被照顾着，心里软软的。', '嗯～烦恼刚刚被你摸走了。', '你的温柔，我收到啦。',
  '再待一会儿吧，这样很安心。', '今天的份，有好好被喜欢呢。', '摸摸头，把好运分你一半。', '唔，笑起来脸都烫烫的。'
];
const waveLines = [
  '嗨，你来啦！', '嗨呀，我在这儿呢～', '今天也要开开心心的呀。', '你好呀，见到你真好。',
  '挥挥手，把烦恼交给海风吧。', '等你好久啦，快坐下歇一会儿。', '今天的阳光，很适合笑呢。', '来，和我一起听听海吧。',
  '你一出现，风都变温柔了。', '嗨～今天有没有好好吃饭？', '我把这片海分享给你。', '愿你的今天，顺顺又安安。',
  '看见你，心情就晴啦。', '花都开好了，就等你了。', '远道而来的人，要开心呀。', '这一下，是专门给你的招呼。'
];
const giggleLines = [
  '呀，被你发现啦～', '好痒呀，嘻嘻。', '海风都听见你啦。', '别挠啦，我最怕痒了。',
  '哎呀，蝴蝶都没你调皮。', '嘻嘻，你点到我啦。', '这里不可以乱碰啦～', '呀，裙角都要被你碰得飘起来了。',
  '再闹，我就用袖子挡住啦。', '你笑起来，比我还好看呢。', '嘿嘿，心跳好像漏了一拍。', '我藏好了，怎么还是被你找到。',
  '嘘——这是我们的小秘密。', '好啦好啦，我分你一半开心。', '一碰就笑，都怪你。', '被你逗得，连脚尖都在笑呢。'
];
const petalLines = [
  '接住这一把，海风味的春天。', '花雨来啦，记得许愿。', '送你一场不赶时间的浪漫。', '落下来的都是好消息。',
  '花瓣落在肩上，会带来好运的。', '我数到三，花就替你开心。一、二——', '把花分你一半，把快乐都给你。', '今天的风，是不是有点甜？',
  '春天没有走，它就藏在花瓣里。', '花都开了，我们也该开心呀。', '捧好哦，这是一小把夏天。', '花瓣迷了路，刚好落在你身边。'
];
const replyLists = { wave: waveLines, pet: petLines, giggle: giggleLines, petal: petalLines };
const replyCursor = { wave: 0, pet: 0, giggle: 0, petal: 0 };
function nextReply(kind) { const a = replyLists[kind]; return a[replyCursor[kind]++ % a.length]; }
function showSpeech(text, duration = 2900) {
  speechText.textContent = text; speech.classList.remove('show'); void speech.offsetWidth; speech.classList.add('show');
  clearTimeout(speechTimer); speechTimer = setTimeout(() => speech.classList.remove('show'), duration);
}
function markInteracted() {
  if (!state.hasInteracted) { state.hasInteracted = true; gestureHint.classList.add('quiet'); clearTimeout(hintTimer); }
}
function updateSpeechPosition() {
  if (!speech.classList.contains('show') || !headRaw) return;
  headRaw.getWorldPosition(headWorld);
  const p = headWorld.clone(); p.y += .115; p.project(camera);
  const sx = (p.x * .5 + .5) * innerWidth, sy = (-p.y * .5 + .5) * innerHeight;
  if (innerWidth > 760) {
    speech.style.left = clamp(sx + innerWidth * .115, 230, innerWidth - 250) + 'px';
    speech.style.top = clamp(sy + 34, 118, innerHeight - 165) + 'px';
  } else {
    const bubbleW = Math.min(178, innerWidth * .47);
    speech.style.left = clamp(sx + 72, 24, innerWidth - bubbleW - 6) + 'px';
    speech.style.top = clamp(sy - 46, 186, innerHeight - 170) + 'px';
  }
}
let fxLayer = null;
function touchFx(clientX, clientY, kind = 'warm') {
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
  if (!fxLayer) {
    fxLayer = document.createElement('div'); fxLayer.id = 'touchFx'; fxLayer.setAttribute('aria-hidden', 'true'); document.body.appendChild(fxLayer);
    const fxs = document.createElement('style');
    fxs.textContent = '#touchFx{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:24}.touch-fx{position:absolute;font:700 24px Georgia,"KaiTi",serif;line-height:1;opacity:0;text-shadow:0 2px 7px rgba(255,252,238,.95);animation:tfx .86s cubic-bezier(.16,.78,.26,1) forwards}@keyframes tfx{0%{opacity:0;transform:translate(-50%,-50%) scale(.35) rotate(-12deg)}18%{opacity:1;transform:translate(-50%,-58%) scale(1.08) rotate(0)}100%{opacity:0;transform:translate(-50%,-175%) scale(1.38) rotate(14deg)}}';
    document.head.appendChild(fxs);
  }
  const glyph = { head: '✿', arm: '♡', lap: '✦', petal: '❀', warm: '✧', wind: '≋', rain: '☂', sun: '✧' }[kind] || '✧';
  const col = { head: '#ff8fa3', arm: '#e96955', lap: '#31978f', petal: '#e9b34e', wind: '#2b9d95', rain: '#4989b0', sun: '#e9b34e', warm: '#3d8f8a' }[kind] || '#3d8f8a';
  const el = document.createElement('span'); el.className = 'touch-fx'; el.textContent = glyph; el.style.left = clientX + 'px'; el.style.top = clientY + 'px'; el.style.color = col;
  fxLayer.appendChild(el); setTimeout(() => el.remove(), 880);
  try { if (navigator.vibrate) navigator.vibrate(kind === 'lap' ? 18 : 9); } catch (e) {}
}
function triggerWave(byUser = true, pt = null) {
  const t = clock.elapsedTime;
  state.waveStart = t; state.lastAutoWave = t; nextAutoWave = t + rand(10.2, 13.2);
  if (byUser) {
    markInteracted();
    showSpeech(nextReply('wave'), 2800);
    const r = waveBtn && waveBtn.getBoundingClientRect(); touchFx(pt ? pt.x : r.left + r.width / 2, pt ? pt.y : r.top + r.height / 2, 'arm');
  }
}
function triggerPet(side = 1, pt = null) {
  markInteracted(); const t = clock.elapsedTime;
  state.petStart = t; state.petSide = side; state.waveStart = -99; state.giggleStart = -99;
  if (headRaw) { headRaw.getWorldPosition(headWorld); burstPetals(headWorld.x, headWorld.y + .13, headWorld.z, 21, .78); }
  showSpeech(nextReply('pet'), 2500);
  touchFx(pt ? pt.x : innerWidth * .5, pt ? pt.y : innerHeight * .24, 'head');
}
function triggerGiggle(x, y, z, count = 16, pt = null) {
  markInteracted(); const t = clock.elapsedTime;
  state.giggleStart = t; state.petStart = -99;
  burstPetals(x, y + .03, z, count, .8);
  showSpeech(nextReply('giggle'), 2300);
  if (pt) touchFx(pt.x, pt.y, 'lap');
}
function triggerPetalRain(pt = null) {
  markInteracted(); const t = clock.elapsedTime;
  const ox = rand(-.12, .12), oz = rand(-.04, .14);
  burstPetals(ox, groundBaseY + 1.0, oz, 42, 1.08);
  if (state.waveW < .12 && state.petW < .12) state.giggleStart = t;
  showSpeech(nextReply('petal'), 2600);
  if (!pt) { const r = petalBtn.getBoundingClientRect(); pt = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  touchFx(pt.x, pt.y, 'petal');
}
function setWeather(index, announce = true) {
  const i = ((index % weather.modes.length) + weather.modes.length) % weather.modes.length, m = weather.modes[i];
  weather.index = i; weather.targetWind = m.targetWind; weather.targetRain = m.targetRain; weather.changedAt = clock.elapsedTime;
  if (weatherBtnEl) {
    weatherBtnEl.classList.toggle('wind', m.id === 'wind'); weatherBtnEl.classList.toggle('rain', m.id === 'rain');
    weatherBtnEl.setAttribute('aria-label', '切换天气，当前：' + m.label); weatherBtnEl.title = '切换天气 · 当前 ' + m.label;
  }
  if (weatherIconEl) weatherIconEl.textContent = m.icon;
  if (weatherLabelEl) weatherLabelEl.textContent = m.label;
  if (announce) {
    markInteracted(); showSpeech(m.speech, 3100);
    const r = weatherBtnEl ? weatherBtnEl.getBoundingClientRect() : null;
    if (r) touchFx(r.left + r.width / 2, r.top + r.height / 2, m.id);
  }
}
const waveBtn = $('#waveBtn'), petalBtn = $('#petalBtn'), recenterBtn = $('#recenterBtn');
waveBtn.addEventListener('click', () => triggerWave(true));
petalBtn.addEventListener('click', triggerPetalRain);
weatherBtnEl.addEventListener('click', () => setWeather(weather.index + 1));

const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pokeAt(clientX, clientY) {
  if (!vrm) return;
  const r = canvas.getBoundingClientRect();
  ndc.set((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObject(vrm.scene, true);
  if (!hits.length) return;
  const hit = hits[0], pt = hit.point;
  headRaw.getWorldPosition(headWorld);
  state.lastPoke = ''; state.lastPokePoint = pt.toArray();
  if (pt.y > headWorld.y - .105) {
    state.lastPoke = 'head'; triggerPet(pt.x >= headWorld.x ? 1 : -1, { x: clientX, y: clientY });
  } else if (Math.abs(pt.x - headWorld.x) > .145) {
    state.lastPoke = 'arm'; triggerWave(true, { x: clientX, y: clientY }); burstPetals(pt.x, pt.y, pt.z, 10, .62);
  } else {
    state.lastPoke = 'lap'; triggerGiggle(pt.x, pt.y, pt.z, 18, { x: clientX, y: clientY });
  }
}
window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  state.pointerX = clamp((e.clientX / innerWidth) * 2 - 1, -1, 1);
  state.pointerY = clamp(-((e.clientY / innerHeight) * 2 - 1), -1, 1);
  state.lastPointerMove = clock.elapsedTime;
});
document.documentElement.addEventListener('pointerleave', () => { state.pointerX = 0; state.pointerY = 0; });

let pointerDownInfo = null;
stage.addEventListener('pointerdown', (e) => {
  markInteracted();
  if (!(e.target.closest && e.target.closest('#musicBtn')) && bgm.paused) playMusic();
  if (e.target === canvas) pointerDownInfo = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, moved: false };
}, true);
canvas.addEventListener('pointermove', (e) => {
  const p = pointerDownInfo;
  if (p && p.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) p.moved = true;
});
canvas.addEventListener('pointerup', (e) => {
  const p = pointerDownInfo; pointerDownInfo = null;
  if (p && !p.moved && p.id === e.pointerId && performance.now() - p.t < 560) pokeAt(e.clientX, e.clientY);
});
canvas.addEventListener('pointercancel', () => { pointerDownInfo = null; });
controls.addEventListener('start', () => { controls.autoRotate = false; clearTimeout(resumeTimer); camTween = null; });
controls.addEventListener('end', () => {
  clearTimeout(resumeTimer);
  if (!reduceMotion) resumeTimer = setTimeout(() => { if (!camTween) controls.autoRotate = true; }, 5200);
});

let camTween = null;
function recenter(animate = true) {
  const h = computeHome(); clearTimeout(resumeTimer); controls.autoRotate = false;
  if (!animate || reduceMotion) {
    camera.position.copy(h.pos); controls.target.copy(h.target); controls.update(); controls.autoRotate = !reduceMotion; camTween = null; return;
  }
  camTween = { p0: camera.position.clone(), p1: h.pos.clone(), t0: controls.target.clone(), t1: h.target.clone(), start: performance.now(), dur: 700 };
}
recenterBtn.addEventListener('click', () => { markInteracted(); recenter(true); });
$('.brand').addEventListener('click', (e) => { e.preventDefault(); markInteracted(); recenter(true); });

addEventListener('resize', () => {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, compactQuality ? 1.6 : 2));
  renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (!state.hasInteracted && !camTween) { homeState = computeHome(); camera.position.copy(homeState.pos); controls.target.copy(homeState.target); controls.update(); }
});

/* ── final boot: every layer is ready before she appears ──────────────────── */
let readyAt = 0, waveSparkDone = false;
async function init() {
  try {
    const gardenPromise = loadBotanicalGarden().catch((e) => { botanicalStats.error = String(e); console.warn('Botanical layer unavailable', e); return botanicalStats; });
    const gltf = await loadModel();
    progress(81, '给裙摆系好风');
    vrm = gltf.userData.vrm;
    if (!vrm) throw new Error('VRM data missing');
    vrm.scene.rotation.y = 0;
    scene.add(vrm.scene);
    styleCharacter(vrm);
    captureBaseRig();
    const poseInfo = settlePose(vrm);
    const springStats = tuneSprings(vrm);
    lookTarget = new THREE.Object3D(); scene.add(lookTarget);
    if (vrm.lookAt) { vrm.lookAt.target = lookTarget; vrm.lookAt.autoUpdate = true; }
    headRaw.getWorldPosition(headWorld); eyeRestY = headWorld.y;
    updateWind(0); vrm.update(0); vrm.scene.updateMatrixWorld(true);
    setMorph('Fcl_EYE_Joy', .10); setMorph('Fcl_MTH_Fun', .285); setMorph('Fcl_MTH_Up', .155); setMorph('Fcl_BRW_Joy', .145);
    progress(88, '让花海记住她的呼吸');
    await gardenPromise;
    progress(95, '把最后一缕阳光别在发间');
    try { renderer.compile(scene, camera); } catch (e) {}
    ready = true; stage.dataset.ready = 'true';
    progress(100, '她坐好了');
    await new Promise((r) => setTimeout(r, 260));
    loading.classList.add('done');
    clock.getDelta();
    readyAt = clock.elapsedTime; nextAutoWave = readyAt + .95;
    state.mode = 'sit'; state.modeStart = readyAt; state.focusX = 0; state.focusZ = 0;
    applyBasePose(); vrm.scene.position.set(0, groundBaseY, .112); vrm.scene.rotation.y = 0;
    lapDrape.visible = true;
    if (vrm.springBoneManager) vrm.springBoneManager.reset();
    vrm.update(0); vrm.scene.updateMatrixWorld(true);
    controls.target.set(.02, .60, 0); const h0 = computeHome(); camera.position.copy(h0.pos); controls.target.copy(h0.target); controls.update();
    hintTimer = setTimeout(() => gestureHint.classList.add('quiet'), 14500);
    setTimeout(() => { if (bgm.paused) playMusic(); }, 350);
    window.__seaV15.poseInfo = poseInfo; window.__seaV15.springStats = springStats;
  } catch (e) {
    console.error(e);
    showError('实时 3D 没能在当前浏览器里加载。可以点上方“打开海报”先看新版封面，或点“再试一次”。');
  }
}

const _handWorld = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
  timeU.value = t; state.elapsed = t;
  if (vrm && ready) {
    updateWeather(t, dt);
    if (!state.freeze && t >= nextAutoWave) {
      state.waveStart = t; state.lastAutoWave = t; nextAutoWave = t + rand(10.2, 13.2); state.waveSparkDone = false;
      if (!state.hasInteracted) { welcomed = true; showSpeech('嗨，你来啦！今天也要开心呀。', 3100); }
    }
    state.mode = 'sit'; lapDrape.visible = true;
    updateCharacter(t, dt);
    if (state.waveW > .84 && !waveSparkDone) {
      waveSparkDone = true; arms.RH.getWorldPosition(_handWorld);
      burstPetals(_handWorld.x, _handWorld.y + .05, _handWorld.z, 10, .64);
    }
    if (state.waveW < .03) waveSparkDone = false;
    updateSpeechPosition();
  }
  if (camTween) {
    const u = clamp((performance.now() - camTween.start) / camTween.dur, 0, 1), e = 1 - Math.pow(1 - u, 3);
    camera.position.lerpVectors(camTween.p0, camTween.p1, e); controls.target.lerpVectors(camTween.t0, camTween.t1, e);
    if (u >= 1) { camTween = null; controls.autoRotate = !reduceMotion; }
  }
  updateAtmosphere(t, dt);
  updateButterflies(t);
  controls.update();
  renderer.render(scene, camera);
  state.frames++;
  if (now - state.fpsAt > 1000) { state.fps = Math.round(state.frames * 1000 / Math.max(1, now - state.fpsAt)); state.frames = 0; state.fpsAt = now; }
}

/* Read-only-ish inspection hooks used by the delivery QA scripts. */
window.__seaV15 = {
  build: '20261226-1328',
  state, get ready() { return ready; }, get vrm() { return vrm; }, get camera() { return camera; }, get controls() { return controls; }, get scene() { return scene; }, get renderer() { return renderer; },
  weather, setWeather,
  replyCatalog() { const out = {}; for (const k of Object.keys(replyLists)) out[k] = [...replyLists[k]]; return out; },
  poseInfo: null, springStats: null,
  triggerWave: () => triggerWave(true), triggerPet: (side = 1) => triggerPet(side), triggerGiggle: (x = 0, y = .5, z = .1, n = 18) => triggerGiggle(x, y, z, n), triggerPetals: triggerPetalRain,
  setCamera(pos, target, auto = false) { controls.autoRotate = auto; camera.position.set(...pos); controls.target.set(...target); controls.update(); renderer.render(scene, camera); },
  setFrozen(opts = {}) { Object.assign(state, opts); },
  resetSprings() { if (vrm && vrm.springBoneManager) vrm.springBoneManager.reset(); return true; },
  setMode(mode, t = clock.elapsedTime) {
    state.mode = mode; state.modeStart = t; state.lastWalkPetal = t;
    if (mode === 'sit') { applyBasePose(); vrm.scene.position.set(0, groundBaseY, .112); vrm.scene.rotation.y = 0; state.focusX = 0; state.focusZ = 0; controls.target.x = .02; controls.target.z = 0; }
    else { state.walkYaw = Math.atan2(-(walkXZ(.004)[0] - walkXZ(0)[0]), walkXZ(.004)[1] - walkXZ(0)[1]); }
    lapDrape.visible = mode === 'sit';
    return true;
  },
  say(text, duration = 2800) { showSpeech(text, duration); },
  experimentLegs(targets) {
    if (!vrm || !targets) return null;
    const h = vrm.humanoid, V = camera.position.constructor, Q = vrm.scene.quaternion.constructor;
    const restLeg = new V(0, -.3641, -.0082).normalize(), restFoot = new V(0, -.0583, .0998).normalize();
    for (const side of ['left', 'right']) {
      const up = new V(...targets[side + 'Upper']).normalize(), low = new V(...targets[side + 'Lower']).normalize(), footDir = new V(...targets[side + 'Foot']).normalize();
      const qUp = new Q().setFromUnitVectors(restLeg, up), qLowWorld = new Q().setFromUnitVectors(restLeg, low);
      const qLowLocal = qUp.clone().invert().multiply(qLowWorld);
      h.getNormalizedBoneNode(side + 'UpperLeg').quaternion.copy(qUp);
      h.getNormalizedBoneNode(side + 'LowerLeg').quaternion.copy(qLowLocal);
      const qBaseFoot = restFoot.clone().applyQuaternion(qLowWorld), qFootWorld = new Q().setFromUnitVectors(qBaseFoot, footDir).multiply(qLowWorld);
      h.getNormalizedBoneNode(side + 'Foot').quaternion.copy(qLowWorld.clone().invert().multiply(qFootWorld));
    }
    vrm.update(0); vrm.scene.updateMatrixWorld(true);
    if (vrm.springBoneManager) vrm.springBoneManager.reset();
    vrm.update(0); vrm.scene.updateMatrixWorld(true);
    let bb = computeSkinnedBounds();
    vrm.scene.position.y += groundHeight(0, .04) + .002 - bb.min.y;
    vrm.update(0); vrm.scene.updateMatrixWorld(true); bb = computeSkinnedBounds();
    groundBaseY = vrm.scene.position.y;
    const out = { bounds: { min: bb.min.toArray().map((x) => +x.toFixed(3)), max: bb.max.toArray().map((x) => +x.toFixed(3)) }, joints: {} };
    for (const n of ['hips', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot', 'leftToes', 'rightToes']) { const p = new V(); h.getNormalizedBoneNode(n).getWorldPosition(p); out.joints[n] = p.toArray().map((x) => +x.toFixed(3)); }
    return out;
  },
  posterIsolate(mode = 'restore') {
    const renderable = (c) => c.isMesh || c.isSprite || c.isPoints || c.isInstancedMesh || c.isGroup;
    if (!this._sceneVis) this._sceneVis = scene.children.map((c) => [c, c.visible]);
    if (mode === 'restore') {
      for (const [c, vis] of this._sceneVis) c.visible = vis;
      if (this._posterFog !== undefined) { scene.fog = this._posterFog; this._posterFog = undefined; }
    } else if (vrm) {
      for (const [c, vis] of this._sceneVis) {
        if (c === vrm.scene) c.visible = mode === 'character';
        else if (mode === 'character' && c === loungeChair) c.visible = vis && state.mode === 'sit';
        else if (c === contactShadow) c.visible = false;
        else if (mode === 'character' && renderable(c)) c.visible = false;
        else c.visible = vis;
      }
      if (mode === 'character') { if (this._posterFog === undefined) this._posterFog = scene.fog; scene.fog = null; }
      else if (this._posterFog !== undefined) { scene.fog = this._posterFog; this._posterFog = undefined; }
    }
    vrm.scene.updateMatrixWorld(true); scene.updateMatrixWorld(true);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL(mode === 'character' ? 'image/png' : 'image/jpeg', .95);
  },
  holdPosterPass(mode = 'restore') {
    // For Page.captureScreenshot: same visibility pass without returning a huge data URL.
    const data = this.posterIsolate(mode);
    return data ? data.length : 0;
  },
  burstAt(x, y, z, count = 20, power = 1) { burstPetals(x, y, z, count, power); },
  stepParticles(seconds, dt = .05) { const base = clock.elapsedTime; const steps = Math.round(seconds / dt); for (let i = 0; i < steps; i++) updateAtmosphere(base + i * dt, dt); },
  particleStats() { const active = particles.petals.filter((p) => p.active); return { active: active.length, ambient: active.filter((p) => p.ambient).length, burst: active.filter((p) => !p.ambient).length }; },
  measureLife() {
    if (!vrm) return null;
    const saved = { ...state };
    const dt = 1 / 30, base = 50, read = (n) => { for (const f of faceMeshes) { const i = f.idx[n]; if (i !== undefined) return f.mesh.morphTargetInfluences[i]; } return 0; };
    const P = new THREE.Vector3(), handR = [], headZ = [], headY = [], chestX = [], E = [], J = [], M = [];
    const tips = { hair: [], sleeve: [], skirt: [] };
    for (const e of springSets) { if (tips[e.kind]) tips[e.kind].push({ b: e.joint.bone, xs: [], ys: [], zs: [] }); }
    const reset = () => { state.freeze = false; state.pointerX = 0; state.pointerY = 0; lookSmooth.x = lookSmooth.y = 0; nextAutoWave = 1e12; };
    reset(); state.waveStart = -99; state.petStart = -99; state.giggleStart = -99; lastBlinkAt = base - 10; nextBlinkAt = base + .32;
    for (let i = 0; i <= 8 * 30; i++) {
      const t = base + i * dt; updateCharacter(t, dt); vrm.scene.updateMatrixWorld(true);
      arms.RH.getWorldPosition(P); handR.push(P.clone()); headZ.push(arms.head.rotation.z * 180 / Math.PI); headY.push(arms.head.rotation.y * 180 / Math.PI); chestX.push(arms.chest.scale.x); E.push(read('Fcl_EYE_Close')); J.push(read('Fcl_EYE_Joy')); M.push(read('Fcl_MTH_Joy'));
      for (const grp of Object.values(tips)) for (const tip of grp) { tip.b.getWorldPosition(P); tip.xs.push(P.x); tip.ys.push(P.y); tip.zs.push(P.z); }
    }
    const span = (a) => Math.max(...a) - Math.min(...a);
    const handIdle = Math.max(...handR.map((v) => v.distanceTo(handR[0])));
    const tipSpan = (grp) => Math.max(...grp.map((q) => Math.hypot(span(q.xs), span(q.ys), span(q.zs))));
    // a complete friendly wave: displacement of the right wrist from the resting lap pose
    reset(); state.waveStart = base + .08; state.petStart = -99; state.giggleStart = -99; nextBlinkAt = base + 100;
    arms.RH.getWorldPosition(P); const waveRest = P.clone(); let waveMax = 0, waveWMax = 0;
    for (let i = 0; i <= 4 * 30; i++) { const t = base + i * dt; updateCharacter(t, dt); vrm.scene.updateMatrixWorld(true); arms.RH.getWorldPosition(P); waveMax = Math.max(waveMax, P.distanceTo(waveRest)); waveWMax = Math.max(waveWMax, state.waveW); }
    // a head pat: closed-eye smile, big head tilt
    reset(); state.waveStart = -99; state.petStart = base + .08; state.petSide = -1; state.giggleStart = -99; nextBlinkAt = base + 100;
    let petJoy = 0, petMouth = 0, petEyeClose = 0; const hz0 = arms.head.rotation.z * 180 / Math.PI; let hzMin = 999, hzMax = -999;
    for (let i = 0; i <= 3 * 30; i++) { const t = base + i * dt; updateCharacter(t, dt); vrm.scene.updateMatrixWorld(true); const z = arms.head.rotation.z * 180 / Math.PI; hzMin = Math.min(hzMin, z); hzMax = Math.max(hzMax, z); petJoy = Math.max(petJoy, read('Fcl_EYE_Joy')); petMouth = Math.max(petMouth, read('Fcl_MTH_Joy')); petEyeClose = Math.max(petEyeClose, read('Fcl_EYE_Close')); }
    Object.assign(state, saved); lookSmooth.x = 0; lookSmooth.y = 0; nextAutoWave = saved ? clock.elapsedTime + 10 : 1e12;
    return {
      idleSeconds: 8,
      breathingChestScaleRangePct: +(span(chestX) * 100).toFixed(2),
      idleRightWristTravelCm: +(handIdle * 100).toFixed(2),
      idleHeadRollRangeDeg: +span(headZ).toFixed(2),
      idleHeadTurnRangeDeg: +span(headY).toFixed(2),
      blinkEyeCloseRange: +(Math.max(...E) - Math.min(...E)).toFixed(3),
      blinkPeakEyeClose: +Math.max(...E).toFixed(3),
      smileMorphRange: +(Math.max(...J) - Math.min(...J)).toFixed(3),
      hairTipSwayRangeCm: +(tipSpan(tips.hair) * 100).toFixed(2),
      sleeveTipSwayRangeCm: +(tipSpan(tips.sleeve) * 100).toFixed(2),
      skirtTipSwayRangeCm: +(tipSpan(tips.skirt) * 100).toFixed(2),
      waveHandTravelCm: +(waveMax * 100).toFixed(1),
      waveWeightPeak: +waveWMax.toFixed(2),
      patHeadTiltRangeDeg: +(hzMax - hzMin).toFixed(1),
      patEyeJoyPeak: +petJoy.toFixed(2),
      patMouthJoyPeak: +petMouth.toFixed(2),
      petEyeClosePeak: +petEyeClose.toFixed(2),
    };
  },
  jointPositions() {
    if (!vrm) return {};
    const out = {}, h = vrm.humanoid;
    for (const n of ['head', 'rightHand', 'leftHand', 'rightLowerArm', 'leftLowerArm', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg']) {
      const b = h.getNormalizedBoneNode(n); if (!b) continue; const p = new THREE.Vector3(); b.getWorldPosition(p); out[n] = p.toArray();
    }
    const tips = {};
    for (const e of springSets) {
      const key = e.joint.bone.name.replace(/_end$/, '').replace(/^J_Sec_/, ''); if (key.includes('_end')) continue;
      if (!(e.kind in tips)) tips[e.kind] = {};
      const p = new THREE.Vector3(); e.joint.bone.getWorldPosition(p); tips[e.kind][key] = p.toArray();
    }
    return { joints: out, tips };
  },
  metrics() {
    if (!vrm) return {};
    const bb = computeSkinnedBounds();
    return { bounds: { min: bb.min.toArray(), max: bb.max.toArray() }, fps: state.fps, flowerGroups: flowerMeshes.map((f) => [f.kind, f.count]), springs: this.springStats, botanicals: botanicalStats, ready: ready, elapsed: state.elapsed };
  },
};

frame(performance.now());
init();
