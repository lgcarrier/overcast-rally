// OVERCAST — custom GLSL ES 3.00 (via Three.js ShaderMaterial) for every surface in the game.
// Wet asphalt + planar reflection, overcast canopy lighting, conifers, cockpit, windshield rain, post.
import * as THREE from 'three';

// ---------- shared uniforms (one object, referenced by every material) ----------
export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.3, 0.85, 0.42).normalize() },
  uSunCol: { value: new THREE.Color(0.32, 0.31, 0.28) },
  uSkyTop: { value: new THREE.Color(1.38, 1.47, 1.56) },
  uSkyHor: { value: new THREE.Color(1.55, 1.6, 1.62) },
  uGround: { value: new THREE.Color(0.035, 0.045, 0.03) },
  uFogCol: { value: new THREE.Color(0.42, 0.48, 0.47) },
  uFogDen: { value: 0.0032 },
  uRain: { value: 1 },
  uWet: { value: 1 },
  uOpen: { value: 0.6 },
  tRefl: { value: null },
  uReflMat: { value: new THREE.Matrix4() },
  uReflPx: { value: new THREE.Vector2(1 / 512, 1 / 256) },
  uBridge: { value: new THREE.Vector2(-10, -10) },
  uWorldToCar: { value: new THREE.Matrix4() },
  uCabinDir: { value: new THREE.Vector3(0, 0.6, -0.8) },
  uHeadPos: { value: new THREE.Vector3() },
  uHeadDir: { value: new THREE.Vector3(0, 0, -1) },
  uHead: { value: 1 },
};

export const COMMON = /* glsl */`
uniform float uTime, uFogDen, uRain, uWet, uOpen, uHead;
uniform vec3 uSunDir, uSunCol, uSkyTop, uSkyHor, uGround, uFogCol, uHeadPos, uHeadDir;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(0.1031,0.1030,0.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x), mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=0.5; } return s; }
// bright, flat overcast dome: the horizon glows, the zenith is a touch darker
vec3 skyCol(vec3 d){
  float t = d.y;
  vec3 c = mix(uSkyHor, uSkyTop, smoothstep(0.0, 0.6, t));
  c *= 1.0 - 0.1*smoothstep(0.25, 1.0, t);
  c += uSunCol*0.45*pow(max(dot(d, uSunDir), 0.0), 6.0);
  c = mix(c, uGround*1.6, smoothstep(0.02, -0.16, t));
  return c;
}
float dapple(vec3 wp){
  vec2 q = wp.xz*0.18 + vec2(uTime*0.045, uTime*0.027);
  return smoothstep(0.38, 0.72, fbm(q) + 0.12*sin(uTime*0.7 + wp.x*0.3));
}
// wet aerial perspective: everything fades into bright rain mist, denser low down
vec3 fogApply(vec3 c, vec3 wp){
  vec3 v = wp - cameraPosition; float dist = length(v);
  float hf = exp(-max(wp.y - cameraPosition.y + 2.0, 0.0)*0.035);
  float f = 1.0 - exp(-dist*uFogDen*(0.5 + 0.8*hf));
  vec3 fc = mix(uFogCol*(0.55 + 0.45*uOpen), skyCol(normalize(v)), 0.22);
  return mix(c, fc, clamp(f, 0.0, 1.0));
}
vec3 overcast(vec3 alb, vec3 n, float ao, float sunAmt){
  float open = 0.42 + 0.58*uOpen;
  vec3 amb = mix(uGround*1.3, uSkyTop*open, n.y*0.5 + 0.5);
  float ndl = max(dot(n, uSunDir), 0.0);
  return alb*(amb*ao + uSunCol*ndl*sunAmt*open);
}
// twin rally headlights (warm halogen), soft cone
vec3 headlight(vec3 wp, vec3 n){
  vec3 d = wp - uHeadPos; float dist = length(d); vec3 l = d/max(dist, 1e-3);
  float cone = smoothstep(0.8, 0.975, dot(l, uHeadDir));
  return vec3(1.0, 0.8, 0.56)*uHead*cone*max(dot(n, -l), 0.0)*22.0/(dist*dist + 6.0);
}
vec3 perturbN(vec3 n, vec3 p, vec2 uv, vec3 tn){
  vec3 dp1 = dFdx(p), dp2 = dFdy(p); vec2 du1 = dFdx(uv), du2 = dFdy(uv);
  vec3 dp2p = cross(dp2, n), dp1p = cross(n, dp1);
  vec3 T = dp2p*du1.x + dp1p*du2.x, B = dp2p*du1.y + dp1p*du2.y;
  float inv = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
  return normalize(T*inv*tn.x + B*inv*tn.y + n*tn.z);
}
float puddle(float s, float d){
  float ad = abs(d);
  float p = 0.5 + 0.5*sin(s*0.21 + 1.7*sin(s*0.047))*cos(d*0.9 + s*0.033 + 1.3*sin(s*0.013));
  p += 0.16*smoothstep(1.8, 3.4, ad) + 0.1*exp(-pow((ad - 1.0)/0.4, 2.0));
  return smoothstep(0.8, 0.9, p)*(1.0 - smoothstep(4.2, 4.8, ad));
}
`;

export const REFL = /* glsl */`
uniform sampler2D tRefl; uniform mat4 uReflMat; uniform vec2 uReflPx;
vec3 reflSample(vec3 wp, vec3 n, float rough, vec3 V){
  vec4 c = uReflMat*vec4(wp, 1.0); vec2 uv = c.xy/c.w;
  uv += n.xz*(0.012 + rough*0.09);
  // vertical streak blur: wet asphalt stretches reflections along the view direction
  float r = 0.6 + rough*14.0;
  vec3 s = texture(tRefl, uv).rgb*0.3;
  s += (texture(tRefl, uv + vec2(0.0, uReflPx.y*r*1.5)).rgb + texture(tRefl, uv - vec2(0.0, uReflPx.y*r*1.5)).rgb)*0.17;
  s += (texture(tRefl, uv + vec2(0.0, uReflPx.y*r*3.5)).rgb + texture(tRefl, uv - vec2(0.0, uReflPx.y*r*3.5)).rgb)*0.11;
  s += (texture(tRefl, uv + vec2(uReflPx.x*r*0.6, 0.0)).rgb + texture(tRefl, uv - vec2(uReflPx.x*r*0.6, 0.0)).rgb)*0.07;
  float e = smoothstep(0.0, 0.04, uv.x)*smoothstep(1.0, 0.96, uv.x)*smoothstep(0.0, 0.04, uv.y)*smoothstep(1.0, 0.96, uv.y);
  vec3 R = reflect(-V, n); R.y = abs(R.y);
  return mix(skyCol(R)*0.7, s, e);
}
`;

const RIPPLES = /* glsl */`
vec2 ripples(vec2 p){
  vec2 acc = vec2(0.0);
  for (int l = 0; l < 2; l++){
    vec2 q = p*(2.4 + float(l)*1.7) + float(l)*7.3;
    vec2 i = floor(q), f = fract(q);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
      vec2 o = vec2(float(x), float(y)); vec2 h = hash22(i + o);
      vec2 c = o + h - f; float d = length(c);
      float t = fract(uTime*0.85 + h.x*7.3 + h.y*3.1);
      float r = t*0.85;
      float ring = sin((d - r)*34.0)*smoothstep(0.14, 0.0, abs(d - r))*(1.0 - t)*(1.0 - t);
      acc += c/max(d, 1e-3)*ring;
    }
  }
  return acc*0.22;
}
`;

export const toLin = (t, srgb) => { if (t) { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; } return t; };

// ---------- 1. wet forest tarmac + planar reflection ----------
export function roadMaterial(tex) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, tAlb: { value: tex.asphaltA }, tNrm: { value: tex.asphaltN }, tRgh: { value: tex.asphaltR }, tNeed: { value: tex.needA }, tNeedN: { value: tex.needN } },
    vertexShader: /* glsl */`
      attribute float aS; attribute float aD; attribute vec3 aT;
      varying vec3 vWP, vN, vT; varying float vS, vD;
      void main(){ vec4 wp = modelMatrix*vec4(position, 1.0); vWP = wp.xyz; vN = normal; vT = aT; vS = aS; vD = aD;
        gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: COMMON + REFL + RIPPLES + /* glsl */`
      uniform sampler2D tAlb, tNrm, tRgh, tNeed, tNeedN; uniform vec2 uBridge;
      varying vec3 vWP, vN, vT; varying float vS, vD;
      void main(){
        float ad = abs(vD);
        vec2 uv = vec2(vD/5.2 + 0.5, vS/5.2);
        vec3 alb = texture(tAlb, uv).rgb;
        vec3 tn = texture(tNrm, uv).xyz*2.0 - 1.0;
        float rg = texture(tRgh, uv).r;
        float big = vnoise(vec2(vS*0.03, vD*0.12 + 9.0));
        float patchM = smoothstep(0.6, 0.63, vnoise(vec2(vS*0.045, vD*0.25 + 3.0)));
        alb *= mix(1.0, 0.6, patchM)*(0.72 + 0.5*big);
        rg = mix(rg, rg*0.75, patchM);
        float edge = ad + (vnoise(vec2(vS*0.6, vD*2.0)) - 0.5)*0.55 + (vnoise(vec2(vS*2.7, vD*3.0)) - 0.5)*0.18;
        float sh = smoothstep(3.5, 3.85, edge);
        vec2 nuv = vWP.xz*0.42;
        vec3 ncol = texture(tNeed, nuv).rgb;
        vec3 nn = texture(tNeedN, nuv).xyz*2.0 - 1.0;
        float mud = smoothstep(0.45, 0.75, vnoise(vWP.xz*0.5) + 0.25*smoothstep(4.4, 5.3, ad));
        ncol = mix(ncol, ncol*vec3(0.5, 0.45, 0.4), mud);
        float spill = smoothstep(2.8, 3.6, ad)*(1.0 - sh)*smoothstep(0.4, 0.75, vnoise(vec2(vS*0.35, vD*1.3)));
        alb = mix(alb, ncol*0.75, spill*0.55);
        alb = mix(alb, ncol, sh); tn = mix(tn, nn, sh); rg = mix(rg, mix(0.8, 0.35, mud), sh);
        float trk = (exp(-pow((ad - 0.92)/0.3, 2.0)) + 0.6*exp(-pow((ad - 2.55)/0.34, 2.0)))*(1.0 - sh);
        float pud = puddle(vS, vD)*uWet;
        if (vS > uBridge.x && vS < uBridge.y && ad < 4.7){
          float pl = fract(vS*3.2); float id = floor(vS*3.2);
          float plank = smoothstep(0.0, 0.07, pl)*smoothstep(1.0, 0.93, pl);
          float grain = vnoise(vec2(vD*1.5 + id*13.0, vS*60.0));
          alb = vec3(0.2, 0.14, 0.09)*(0.65 + 0.55*hash12(vec2(id, 2.0)))*(0.7 + 0.4*grain)*mix(0.25, 1.0, plank);
          rg = 0.45; tn = vec3(0.0, (1.0 - plank)*0.8*sign(pl - 0.5), 1.0); pud *= 0.15; trk *= 0.4; sh = 0.0;
        }
        alb *= mix(1.0, 0.42, uWet*(1.0 - sh*0.35));
        alb *= 1.0 - trk*0.3;
        rg = clamp(rg*mix(1.0, 0.38, uWet) - trk*0.2, 0.03, 1.0);
        rg = mix(rg, 0.012, pud);
        vec3 N = normalize(vN), Tg = normalize(vT - N*dot(vT, N)), Bt = cross(Tg, N);
        float bk = mix(1.0, 0.04, pud);
        vec3 n = normalize(N + (Bt*tn.x + Tg*tn.y)*mix(1.1, 0.8, sh)*bk);
        vec2 rp = ripples(vWP.xz)*mix(0.25, 1.0, pud)*uRain*(1.0 - sh); n = normalize(n + vec3(rp.x, 0.0, rp.y));
        vec3 V = normalize(cameraPosition - vWP);
        float NoV = clamp(dot(n, V), 0.0, 1.0);
        float F = 0.025 + 0.975*pow(1.0 - NoV, 5.0);
        vec3 diff = overcast(alb, n, 1.0 - 0.2*sh, dapple(vWP)*0.3) + alb*headlight(vWP, n);
        vec3 refl = reflSample(vWP, n, rg, V);
        float k = F*mix(pow(1.0 - rg, 1.6), 1.0, pud);
        k = max(k, pud*0.18)*(1.0 - sh*0.7);
        vec3 Lh = normalize(uHeadPos - vWP), H = normalize(Lh + V);
        float hs = pow(max(dot(n, H), 0.0), mix(20.0, 300.0, 1.0 - rg))*(1.0 - rg);
        vec3 col = diff*(1.0 - k) + refl*k + headlight(vWP, vec3(0.0, 1.0, 0.0))*hs*0.6;
        gl_FragColor = vec4(fogApply(col, vWP), 1.0);
      }`,
  });
}

// ---------- forest floor / cut banks / ditches ----------
export function terrainMaterial(tex) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, tNeed: { value: tex.needA }, tNeedN: { value: tex.needN } },
    vertexShader: /* glsl */`
      attribute float aD; attribute float aS; attribute float aShade;
      varying vec3 vWP, vN; varying float vD, vS, vShade;
      void main(){ vec4 wp = modelMatrix*vec4(position, 1.0); vWP = wp.xyz; vN = normal; vD = aD; vS = aS; vShade = aShade;
        gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: COMMON + REFL + RIPPLES + /* glsl */`
      uniform sampler2D tNeed, tNeedN;
      varying vec3 vWP, vN; varying float vD, vS, vShade;
      void main(){
        vec3 N = normalize(vN); float ad = abs(vD);
        vec2 p = vWP.xz;
        vec3 tx = texture(tNeed, p*0.33).rgb;
        vec3 tx2 = texture(tNeed, p*0.071 + 0.37).rgb;
        float m = vnoise(p*0.3)*0.55 + vnoise(p*1.4)*0.3 + vnoise(p*6.0)*0.15;
        vec3 cMoss = vec3(0.05, 0.1, 0.022)*(0.6 + 0.8*vnoise(p*3.5));
        vec3 floorC = mix(tx, tx2, 0.35);
        vec3 alb = mix(floorC, cMoss*(0.6 + 2.0*tx.g), smoothstep(0.45, 0.66, m)*0.8);
        alb = mix(alb, alb*vec3(0.85, 1.15, 0.7), smoothstep(6.4, 5.6, ad)*0.6);
        float slope = 1.0 - N.y;
        alb = mix(alb, vec3(0.11, 0.09, 0.07)*(0.7 + 0.6*vnoise(p*2.0 + vWP.y)), smoothstep(0.35, 0.6, slope)*0.7);
        float ditch = smoothstep(1.4, 0.3, abs(ad - 7.6));
        alb = mix(alb, tx*vec3(0.45, 0.4, 0.35), ditch*0.85);
        float water = ditch*smoothstep(0.45, 0.6, vnoise(vec2(vS*0.12, sign(vD)*5.0)))*smoothstep(0.9, 0.4, abs(ad - 7.6));
        float ao = mix(1.0, 0.45, smoothstep(8.5, 15.0, ad))*vShade;
        vec3 tn = texture(tNeedN, p*0.33).xyz*2.0 - 1.0;
        vec3 n = normalize(N + vec3(tn.x, 0.0, tn.y)*0.6);
        if (water > 0.01){ vec2 rp = ripples(p)*water; n = normalize(N + vec3(rp.x, 0.0, rp.y)); }
        vec3 col = overcast(alb*mix(1.0, 0.55, uWet), n, ao, dapple(vWP)*0.35*vShade) + alb*headlight(vWP, n)*0.6;
        vec3 V = normalize(cameraPosition - vWP); float F = 0.03 + 0.97*pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
        col += skyCol(reflect(-V, n))*F*0.12*uWet*ao;
        if (water > 0.01) col = mix(col, reflSample(vWP, n, 0.05, V), F*water + water*0.15);
        gl_FragColor = vec4(fogApply(col, vWP), 1.0);
      }`,
  });
}

// ---------- 2. conifers (instanced bough cards + bark trunk + dark core) ----------
export function treeMaterial(tex) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, tFol: { value: tex.foliage }, tBark: { value: tex.barkA }, tBarkN: { value: tex.barkN } },
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    vertexShader: /* glsl */`
      uniform float uTime;
      attribute float aKind;
      varying vec3 vWP, vN, vSph; varying vec2 vUv; varying float vKind, vH, vTint;
      void main(){
        vec3 base = instanceMatrix[3].xyz;
        vec3 p = position;
        float sw = sin(uTime*0.8 + base.x*0.07 + base.z*0.05)*0.014 + sin(uTime*2.1 + base.x*0.9)*0.004;
        float lever = aKind > 1.1 && aKind < 1.5 ? p.x*p.x*0.6 : p.y*p.y;
        p.x += sw*lever; p.z += sw*0.6*lever; p.y -= abs(sw)*lever*0.4*step(1.1, aKind);
        vec4 wp = modelMatrix*instanceMatrix*vec4(p, 1.0);
        vWP = wp.xyz; vUv = uv; vKind = aKind; vH = aKind > 1.1 && aKind < 1.5 ? 0.72 : position.y;
        vN = normalize(mat3(modelMatrix*instanceMatrix)*normal);
        vec3 rad = wp.xyz - (modelMatrix*vec4(base, 1.0)).xyz; rad.y = 0.0;
        vSph = normalize(rad + vec3(0.0, length(rad)*0.9 + 0.3, 0.0));
        vTint = fract(sin(dot(base.xz, vec2(12.9898, 78.233)))*43758.5453);
        gl_Position = projectionMatrix*viewMatrix*wp;
      }`,
    fragmentShader: COMMON + /* glsl */`
      uniform sampler2D tFol, tBark, tBarkN;
      varying vec3 vWP, vN, vSph; varying vec2 vUv; varying float vKind, vH, vTint;
      void main(){
        vec3 col;
        vec3 V = normalize(cameraPosition - vWP);
        if (vKind < 0.5){
          vec2 buv = vUv*vec2(2.0, 9.0);
          vec3 alb = texture(tBark, buv).rgb*mix(0.7, 0.95, vTint);
          vec3 tn = texture(tBarkN, buv).xyz*2.0 - 1.0;
          vec3 n = perturbN(normalize(vN), vWP, buv, normalize(tn*vec3(1.6, 1.6, 1.0)));
          float wetStreak = smoothstep(0.45, 0.8, vnoise(vec2(vUv.x*20.0, vUv.y*3.0)));
          alb *= mix(1.0, 0.6, wetStreak);
          col = overcast(alb, n, mix(0.25, 0.75, smoothstep(0.0, 0.5, vH)), 0.1) + alb*headlight(vWP, n);
          float F = 0.04 + 0.96*pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
          col += skyCol(reflect(-V, n))*F*0.25*wetStreak*(0.4 + 0.6*uOpen);
        } else if (vKind < 1.5){
          vec4 t = texture(tFol, vUv);
          if (t.a < 0.5) discard;
          vec3 alb = t.rgb*mix(vec3(0.62, 0.8, 0.72), vec3(0.78, 0.84, 0.62), vTint)*0.55;
          vec3 fn = normalize(vN)*(gl_FrontFacing ? 1.0 : -1.0);
          vec3 n = normalize(mix(fn, vSph, 0.6));
          float uu = fract(vUv.x*2.0);
          float ao = mix(0.28, 1.0, smoothstep(0.0, 0.45, uu))*mix(0.4, 1.05, smoothstep(0.0, 0.9, vH));
          col = overcast(alb, n, ao, 0.3*dapple(vWP)) + alb*headlight(vWP, n)*0.5;
          // light leaking through the needles when looking up at the bright sky
          float back = pow(clamp(dot(-V, vec3(0.0, 1.0, 0.0))*0.8 + 0.25, 0.0, 1.0), 2.0);
          col += alb*vec3(0.9, 1.05, 0.7)*uSkyTop*back*0.35*(0.4 + 0.6*uOpen)*smoothstep(0.5, 0.9, t.a);
          // wet needle glints
          float F = 0.04 + 0.96*pow(1.0 - clamp(dot(fn, V), 0.0, 1.0), 5.0);
          col += skyCol(reflect(-V, n))*F*0.12*ao*hash12(floor(vUv*256.0));
        } else {
          vec3 alb = vec3(0.022, 0.035, 0.022)*(0.8 + 0.4*vnoise(vWP.xz*3.0 + vWP.y*4.0));
          col = overcast(alb, normalize(vSph), mix(0.25, 0.7, vH), 0.0);
        }
        gl_FragColor = vec4(fogApply(col, vWP), 1.0);
      }`,
  });
}

// ---------- generic lit world props (logs, rocks, posts, chevrons, rails, ferns) ----------
export function propMaterial(o = {}) {
  const defines = {};
  if (o.map) defines.USE_MAP_ = 1; if (o.rock) defines.ROCK = 1; if (o.alpha) defines.ALPHA = 1; if (o.retro) defines.RETRO = 1;
  return new THREE.ShaderMaterial({
    defines, side: o.alpha ? THREE.DoubleSide : THREE.FrontSide, alphaToCoverage: !!o.alpha,
    uniforms: { ...U, map: { value: o.map || null }, uColor: { value: new THREE.Color(o.color ?? 0xffffff) }, uRep: { value: new THREE.Vector2(...(o.rep || [1, 1])) }, uRough: { value: o.rough ?? 0.7 } },
    vertexShader: /* glsl */`
      uniform float uTime;
      varying vec3 vWP, vN, vOP; varying vec2 vUv; varying float vTint;
      void main(){
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = modelMatrix*instanceMatrix;
          vTint = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233)))*43758.5453);
        #else
          vTint = 0.5;
        #endif
        vec3 p = position;
        #ifdef ALPHA
          float sw = sin(uTime*1.3 + m[3].x*0.5 + m[3].z*0.3)*0.05*p.y*p.y; p.x += sw;
        #endif
        vec4 wp = m*vec4(p, 1.0); vWP = wp.xyz; vOP = position; vUv = uv;
        vN = normalize(mat3(m)*normal);
        gl_Position = projectionMatrix*viewMatrix*wp;
      }`,
    fragmentShader: COMMON + /* glsl */`
      uniform sampler2D map; uniform vec3 uColor; uniform vec2 uRep; uniform float uRough;
      varying vec3 vWP, vN, vOP; varying vec2 vUv; varying float vTint;
      void main(){
        vec3 n = normalize(vN);
        #ifdef ALPHA
          n *= gl_FrontFacing ? 1.0 : -1.0;
        #endif
        vec3 alb = uColor;
        #ifdef USE_MAP_
          vec4 t = texture(map, vUv*uRep);
          #ifdef ALPHA
            if (t.a < 0.42) discard;
          #endif
          alb *= t.rgb;
        #endif
        #ifdef ROCK
          float r = vnoise(vOP.xz*3.0 + vOP.y*2.0)*0.5 + vnoise(vOP.xy*9.0)*0.3 + vnoise(vOP.yz*20.0)*0.2;
          alb = mix(vec3(0.17, 0.17, 0.16), vec3(0.32, 0.31, 0.29), r);
          float moss = smoothstep(0.2, 0.7, n.y + (vnoise(vWP.xz*2.0) - 0.5)*0.8);
          alb = mix(alb, vec3(0.09, 0.17, 0.04)*(0.7 + 0.6*r), moss);
        #endif
        alb *= mix(0.85, 1.15, vTint);
        vec3 col = overcast(alb*mix(1.0, 0.7, uWet), n, 0.85, 0.4*dapple(vWP));
        vec3 V = normalize(cameraPosition - vWP);
        float F = 0.04 + 0.96*pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
        vec3 R = reflect(-V, n);
        #ifndef ALPHA
        col += skyCol(R)*F*(1.0 - uRough)*0.6*uWet;
        #endif
        #ifdef RETRO
          col += alb*1.1*pow(clamp(dot(n, V), 0.0, 1.0), 4.0);
        #endif
        gl_FragColor = vec4(fogApply(col, vWP), 1.0);
      }`,
  });
}

// ---------- overcast sky dome with moving storm clouds + distant forested ridges ----------
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U }, side: THREE.BackSide, depthWrite: false,
    vertexShader: /* glsl */`varying vec3 vWP; void main(){ vec4 wp = modelMatrix*vec4(position, 1.0); vWP = wp.xyz; gl_Position = projectionMatrix*viewMatrix*wp; gl_Position.z = gl_Position.w*0.99999; }`,
    fragmentShader: COMMON + /* glsl */`
      varying vec3 vWP;
      void main(){
        vec3 d = normalize(vWP - cameraPosition);
        vec3 c = skyCol(d);
        if (d.y > -0.05){
          vec2 q = d.xz/(max(d.y, 0.0) + 0.15);
          vec2 w = vec2(uTime*0.012, uTime*0.005);
          float cl = fbm(q*0.45 + w)*0.6 + fbm(q*1.5 - w*1.6)*0.4;
          c *= mix(1.06, 0.82, smoothstep(0.35, 0.8, cl));
        }
        float az = atan(d.z, d.x);
        float ridge = 0.03 + 0.05*fbm(vec2(az*2.2, 1.0)) + 0.012*vnoise(vec2(az*60.0, 3.0)) + 0.01*vnoise(vec2(az*190.0, 5.0));
        float ridge2 = 0.015 + 0.03*fbm(vec2(az*3.7, 9.0)) + 0.012*vnoise(vec2(az*140.0, 7.0));
        vec3 far = mix(uFogCol, uSkyHor, 0.45)*0.9;
        vec3 near = uFogCol*0.62*vec3(0.88, 1.0, 0.95);
        c = mix(c, far, smoothstep(ridge + 0.004, ridge - 0.004, d.y)*0.8);
        c = mix(c, near, smoothstep(ridge2 + 0.003, ridge2 - 0.003, d.y)*0.85);
        c = mix(c, uFogCol*0.55, smoothstep(0.0, -0.1, d.y));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

// ---------- rally car paint (hood) with clear-coat reflections and rain beads ----------
export function paintMaterial(o = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uBase: { value: new THREE.Color(o.base ?? 0x1b2026) }, uStripe: { value: new THREE.Color(o.stripe ?? 0xd8551c) }, uStripe2: { value: new THREE.Color(0xe8e6df) } },
    vertexShader: /* glsl */`varying vec3 vWP, vN; varying vec2 vUv; void main(){ vec4 wp = modelMatrix*vec4(position, 1.0); vWP = wp.xyz; vN = normalize(mat3(modelMatrix)*normal); vUv = uv; gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: COMMON + REFL + /* glsl */`
      uniform vec3 uBase, uStripe, uStripe2; varying vec3 vWP, vN; varying vec2 vUv;
      void main(){
        vec3 n = normalize(vN);
        float sx = vUv.x - 0.5;
        float st = smoothstep(0.085, 0.08, abs(sx - 0.17)); float st2 = smoothstep(0.03, 0.026, abs(sx - 0.29));
        vec3 alb = mix(uBase, uStripe, st); alb = mix(alb, uStripe2, st2);
        vec2 p = vUv*vec2(70.0, 55.0); vec2 i = floor(p), f = fract(p); vec2 h = hash22(i);
        vec2 c = f - 0.5 - (h - 0.5)*0.5; float rb = 0.12 + 0.2*h.x; float bead = smoothstep(rb, rb*0.7, length(c))*step(0.35, h.y);
        vec3 nb = normalize(n + vec3(c.x, 0.0, c.y)*bead*4.0);
        vec3 V = normalize(cameraPosition - vWP);
        float F = 0.05 + 0.95*pow(1.0 - clamp(dot(nb, V), 0.0, 1.0), 5.0);
        vec3 refl = reflSample(vWP, nb, 0.08, V);
        vec3 col = overcast(alb, n, 0.9, 0.3) + refl*(F*0.3 + 0.01);
        col += vec3(0.6)*bead*pow(max(dot(reflect(-V, nb), uSunDir), 0.0), 20.0);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// ---------- cockpit interior: alcantara, paint, metal, gauges (canopy-opening lit) ----------
export function interiorMaterial(o = {}) {
  const defines = {}; if (o.map) defines.USE_MAP_ = 1; if (o.nmap) defines.USE_NMAP = 1; if (o.emap) defines.USE_EMAP = 1; if (o.direct) defines.MAP_DIRECT = 1;
  return new THREE.ShaderMaterial({
    defines, side: o.side ?? THREE.DoubleSide, transparent: !!o.transparent,
    uniforms: { ...U, map: { value: o.map || null }, nmap: { value: o.nmap || null }, emap: { value: o.emap || null },
      uColor: { value: new THREE.Color(o.color ?? 0x222222) }, uEmissive: { value: new THREE.Color(o.emissive ?? 0x000000) },
      uRough: { value: o.rough ?? 0.8 }, uMetal: { value: o.metal ?? 0 }, uRep: { value: new THREE.Vector2(...(o.rep || [1, 1])) }, uNs: { value: o.ns ?? 1 },
      uSheen: { value: o.sheen ?? 0 }, uMapAmt: { value: o.mapAmt ?? 1 }, uAO: { value: o.ao ?? 1 } },
    vertexShader: /* glsl */`
      uniform mat4 uWorldToCar;
      varying vec3 vWP, vN, vCP; varying vec2 vUv;
      void main(){ vec4 wp = modelMatrix*vec4(position, 1.0); vWP = wp.xyz; vCP = (uWorldToCar*wp).xyz; vN = normalize(mat3(modelMatrix)*normal); vUv = uv;
        gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: COMMON + /* glsl */`
      uniform sampler2D map, nmap, emap; uniform vec3 uColor, uEmissive, uCabinDir; uniform float uRough, uMetal, uNs, uSheen, uMapAmt, uAO; uniform vec2 uRep;
      varying vec3 vWP, vN, vCP; varying vec2 vUv;
      void main(){
        vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
        vec2 uv = vUv*uRep;
        vec3 alb = uColor; float rough = uRough;
        #ifdef USE_MAP_
          vec3 tx = texture(map, uv).rgb, avg = textureLod(map, vec2(0.5), 12.0).rgb + 0.004;
          vec3 det = tx/avg;
          #ifdef MAP_DIRECT
            det = tx;
          #endif
          alb *= mix(vec3(1.0), det, uMapAmt);
          rough = clamp(rough - (dot(det, vec3(0.333)) - 1.0)*0.15*uMapAmt, 0.03, 1.0);
        #endif
        #ifdef USE_NMAP
          vec3 tn = texture(nmap, uv).xyz*2.0 - 1.0; tn.xy *= uNs;
          n = perturbN(n, vWP, uv, normalize(tn));
        #endif
        // cabin occlusion: bright up at the glass line, deep in the footwell and under the dash
        float occl = smoothstep(0.3, 1.05, vCP.y)*0.72 + 0.28;
        occl *= mix(1.0, 0.62, smoothstep(-0.3, 0.7, vCP.z)*smoothstep(1.25, 0.85, vCP.y));
        occl *= mix(0.5, 1.0, clamp(smoothstep(-1.0, -0.62, vCP.z) + smoothstep(0.78, 0.9, vCP.y), 0.0, 1.0));
        occl *= uAO;
        vec3 L = normalize(uCabinDir);
        vec3 V = normalize(cameraPosition - vWP);
        float open = 0.45 + 0.85*uOpen;
        vec3 sky = uSkyTop*open;
        float wrp = clamp(dot(n, L)*0.5 + 0.5, 0.0, 1.0);
        float sideW = n.x*n.x;
        vec3 irr = sky*(0.045 + 0.7*wrp*wrp*wrp) + vec3(0.05, 0.075, 0.05)*open*(0.3 + 0.7*sideW) + sky*0.07*max(n.y, 0.0);
        vec3 diff = alb*irr*occl;
        vec3 R = reflect(-V, n);
        float up = dot(R, L);
        vec3 env = mix(vec3(0.01, 0.014, 0.01), sky*1.1, smoothstep(-0.25, 0.8, up));
        float NoV = clamp(dot(n, V), 0.0, 1.0);
        vec3 F0 = mix(vec3(0.04), alb, uMetal);
        vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0)*pow(1.0 - NoV, 5.0);
        float gloss = pow(1.0 - rough, 2.0);
        vec3 spec = F*env*occl*(0.15 + 0.85*gloss);
        spec += F*sky*occl*pow(max(up, 0.0), mix(3.0, 140.0, gloss))*mix(0.2, 3.0, gloss)*0.5;
        float sheen = pow(1.0 - NoV, 4.0)*uSheen;
        vec3 col = diff*(1.0 - uMetal*0.9) + spec + sky*occl*sheen*0.1*(0.3 + alb*3.0) + uEmissive;
        #ifdef USE_EMAP
          col += texture(emap, vUv).rgb*1.6;
        #endif
        gl_FragColor = vec4(col, 0.0);
      }`,
  });
}

// ---------- 3. windshield: refracted rain, analytic wiper-cleared arcs, mist ----------
export const GLASS = { W: 1.4, H: 0.9, P1: [-0.43, -0.035], P2: [0.17, -0.035], L1: 0.64, L2: 0.58, A: 1.78, T: 1.64, TU: 0.6, TD: 0.6 };
export function glassMaterial(tDrops) {
  const G = GLASS, f = (x) => x.toFixed(4);
  return new THREE.ShaderMaterial({
    uniforms: { ...U, tOutside: { value: null }, tDrops: { value: tDrops }, uRes: { value: new THREE.Vector2(1, 1) }, uWT: { value: 0 }, uMist: { value: 1 }, uSpeed: { value: 0 } },
    vertexShader: /* glsl */`varying vec2 vUv; varying vec3 vWP; void main(){ vUv = uv; vec4 wp = modelMatrix*vec4(position, 1.0); vWP = wp.xyz; gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: COMMON + /* glsl */`
      uniform sampler2D tOutside, tDrops; uniform vec2 uRes; uniform float uWT, uMist, uSpeed;
      varying vec2 vUv; varying vec3 vWP;
      float easeInv(float y){ return acos(clamp(1.0 - 2.0*y, -1.0, 1.0))/3.14159265; }
      float sinceWipe(vec2 g, vec2 piv, float r1){
        vec2 q = g - piv; float r = length(q);
        if (r < 0.09 || r > r1) return 99.0;
        float phi = atan(q.y, q.x);
        if (phi < 0.0 || phi > ${f(G.A)}) return 99.0;
        float x = easeInv(phi/${f(G.A)});
        float tu = ${f(G.TU)}*x, td = ${f(G.TU)} + ${f(G.TD)}*(1.0 - x), t = uWT;
        if (t >= td) return t - td; if (t >= tu) return t - tu; return t + (${f(G.T)} - td);
      }
      vec3 micro(vec2 g, float since, float sc, float seed){
        vec2 p = g*sc; vec2 i = floor(p), f = fract(p);
        vec2 h = hash22(i + seed);
        float born = 0.25 + h.x*5.0;
        float vis = step(born, since)*step(0.28, h.y);
        vec2 c = f - (0.25 + 0.5*hash22(i + seed + 3.1));
        float rad = 0.09 + 0.24*h.y*h.y;
        float d = length(c)/rad;
        float m = vis*smoothstep(1.0, 0.82, d);
        return vec3(c/rad*m, m);
      }
      void main(){
        vec2 suv = gl_FragCoord.xy/uRes; vec2 px = 1.0/uRes;
        vec2 g = vec2((vUv.x - 0.5)*${f(G.W)}, vUv.y*${f(G.H)});
        float since = min(sinceWipe(g, vec2(${f(G.P1[0])}, ${f(G.P1[1])}), ${f(G.L1)}), sinceWipe(g, vec2(${f(G.P2[0])}, ${f(G.P2[1])}), ${f(G.L2)}));
        float sc = since*uMist;
        vec3 m1 = micro(g, sc, 160.0, 0.0), m2 = micro(g, sc*0.8, 100.0, 17.0), m3 = micro(g, sc*1.3, 290.0, 41.0);
        float mist = clamp(m1.z + m2.z + m3.z*0.8, 0.0, 1.0)*uRain;
        vec2 moff = -(m1.xy + m2.xy*1.3 + m3.xy*0.5)*0.0055*uRain;
        vec4 dr = texture(tDrops, vUv);
        float big = dr.a; vec2 bn = dr.rg*2.0 - 1.0; float r = length(bn);
        // every drop is a tiny fisheye lens: an inverted, minified image of the world behind it
        vec2 lens = -bn*(0.012 + 0.016*dr.b)*vec2(uRes.y/uRes.x, 1.0);
        vec2 off = mix(moff, lens, big);
        float film = exp(-since*5.0)*(0.5 + 0.5*vnoise(vec2(length(g)*400.0, 0.0)));
        float haze = smoothstep(2.0, 6.0, since);
        float bl = clamp(mist*0.3 + haze*0.25 + film*0.4, 0.0, 1.0)*(1.0 - big);
        vec3 col = texture(tOutside, suv + off).rgb;
        if (bl > 0.02){
          float br = 2.0 + 5.0*haze;
          vec3 b = (texture(tOutside, suv + off + vec2(px.x*br, px.y)).rgb + texture(tOutside, suv + off - vec2(px.x*br, px.y)).rgb
                 + texture(tOutside, suv + off + vec2(-px.x, px.y*br)).rgb + texture(tOutside, suv + off + vec2(px.x, -px.y*br)).rgb)*0.25;
          col = mix(col, b, bl);
        }
        vec3 skyL = uSkyTop*(0.45 + 0.55*uOpen);
        col = mix(col, col*0.92 + skyL*0.01, big);
        float rim = smoothstep(0.6, 0.97, r)*big;
        col *= 1.0 - rim*0.8;
        float cres = smoothstep(0.55, 0.88, r)*smoothstep(0.99, 0.86, r)*smoothstep(0.0, 0.8, bn.y)*big;
        col += skyL*cres*0.45;
        col += skyL*0.9*smoothstep(0.16, 0.0, length(bn - vec2(-0.25, 0.42)))*big;
        col += col*0.4*smoothstep(0.45, 0.0, length(bn - vec2(0.0, -0.5)))*big;
        vec2 mb = m1.xy + m2.xy; float mr = length(mb);
        col *= 1.0 - 0.45*smoothstep(0.6, 1.0, mr)*mist*(1.0 - big);
        col += skyL*0.35*smoothstep(0.25, 0.0, length(mb - vec2(-0.2, 0.45)))*mist*(1.0 - big);
        col = col*(1.0 - 0.06*mist - 0.05*haze) + uSkyHor*(0.004*mist + 0.012*haze + 0.008*film)*(0.5 + 0.5*uOpen);
        col *= vec3(0.94, 0.965, 0.96);
        float strip = smoothstep(0.862, 0.875, vUv.y);
        col = mix(col, col*0.16 + vec3(0.003, 0.0035, 0.004), strip);
        col += vec3(0.012, 0.013, 0.014)*smoothstep(0.28, 0.0, vUv.y)*(0.4 + uOpen);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

export function sideGlassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, tOutside: { value: null }, uRes: { value: new THREE.Vector2(1, 1) } },
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`,
    fragmentShader: COMMON + /* glsl */`
      uniform sampler2D tOutside; uniform vec2 uRes; varying vec2 vUv;
      void main(){
        vec2 suv = gl_FragCoord.xy/uRes;
        vec2 p = vUv*vec2(90.0, 40.0); vec2 i = floor(p), f = fract(p); vec2 h = hash22(i);
        vec2 c = f - 0.5; c.y *= 0.5; float d = length(c)/(0.1 + 0.25*h.x); float m = smoothstep(1.0, 0.7, d)*step(0.4, h.y);
        vec3 col = texture(tOutside, suv - c*m*0.02).rgb*(1.0 - 0.3*m)*vec3(0.85, 0.9, 0.9);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

export function dropMaterial() {
  return new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec4 iDrop; varying vec2 vQ;
      void main(){ vQ = position.xy; vec2 p = iDrop.xy + position.xy*iDrop.zw; gl_Position = projectionMatrix*viewMatrix*vec4(p, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      varying vec2 vQ;
      void main(){ float r2 = dot(vQ, vQ); if (r2 > 1.0) discard; vec2 q = vQ; q.y = q.y*0.85 + 0.15*(r2 - 0.5);
        gl_FragColor = vec4(q*0.5 + 0.5, sqrt(1.0 - r2), smoothstep(1.0, 0.85, r2)); }`,
  });
}

const FSV = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export function blitMaterial() {
  return new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: FSV,
    fragmentShader: /* glsl */`uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture(t, vUv).rgb, 1.0); }` });
}

// ---------- 4. folded filmic "overcast print" post ----------
export function postMaterial() {
  return new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { tScene: { value: null }, uBlur: { value: 0 }, uFocus: { value: new THREE.Vector2(0.5, 0.58) }, uExposure: { value: 1.0 }, uTime: { value: 0 }, uAspect: { value: 1 }, uBoost: { value: 0 }, uFade: { value: 0 } },
    vertexShader: FSV,
    fragmentShader: /* glsl */`
      uniform sampler2D tScene; uniform float uBlur, uExposure, uTime, uAspect, uBoost, uFade; uniform vec2 uFocus; varying vec2 vUv;
      float h(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
      vec3 curve(vec3 x){ vec3 a = x*(2.51*x + 0.03); vec3 b = x*(2.43*x + 0.59) + 0.14; return clamp(a/b, 0.0, 1.0); }
      vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
      void main(){
        vec4 s = texture(tScene, vUv);
        vec3 c = s.rgb;
        // speed blur on the world only (cabin pixels carry alpha 0)
        vec2 dir = vUv - uFocus;
        float amt = uBlur*smoothstep(0.1, 0.6, length(dir*vec2(uAspect, 1.0)))*s.a;
        if (amt > 0.002){
          float ws = 1.0;
          for (int i = 1; i < 8; i++){
            float t = float(i)/7.0; vec4 q = texture(tScene, vUv - dir*amt*t*0.07);
            float w = q.a*(1.0 - t*0.6); c += q.rgb*w; ws += w;
          }
          c /= ws;
        }
        if (!(c.r + c.g + c.b < 1e5)) c = vec3(0.0);
        // overcast print: ACES-fitted shoulder for the bright sky gap, deep but open blacks
        c = curve(c*uExposure);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, 0.9);
        c *= mix(vec3(0.94, 1.0, 1.03), vec3(1.02, 1.0, 0.975), smoothstep(0.03, 0.5, l));
        c = mix(c, c*c*(3.0 - 2.0*c), 0.16);
        vec2 q = vUv - 0.5; q.x *= uAspect;
        c *= 1.0 - (0.17 + uBoost*0.15)*smoothstep(0.5, 1.25, length(q));
        c = mix(c, vec3(0.0), uFade);
        c = srgb(clamp(c, 0.0, 1.0));
        // ~1% luminance micro-grain in display space (never turns the shadows into static)
        float gr = h(gl_FragCoord.xy + fract(uTime*7.13)*391.0) + h(gl_FragCoord.xy*1.37 + fract(uTime*3.7)*97.0) - 1.0;
        c += gr*0.011*(1.0 - 0.6*dot(c, vec3(0.333)));
        c += (h(gl_FragCoord.xy + 0.5) - 0.5)/255.0;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}
