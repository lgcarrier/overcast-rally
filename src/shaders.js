// OVERCAST — custom GLSL ES 3.00 (via Three.js ShaderMaterial) for every surface in the game.
// Wet asphalt + planar reflection, overcast canopy lighting, conifers, cockpit, windshield rain, post.
import * as THREE from 'three';

// ---------- shared uniforms (one object, referenced by every material) ----------
export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.3, 0.85, 0.42).normalize() },
  uSunCol: { value: new THREE.Color(0.32, 0.31, 0.28) },
  uSkyTop: { value: new THREE.Color(1.33, 1.43, 1.50) },
  uSkyHor: { value: new THREE.Color(1.29, 1.39, 1.46) },
  uGround: { value: new THREE.Color(0.035, 0.045, 0.03) },
  uFogCol: { value: new THREE.Color(0.09, 0.13, 0.146) },
  uFogDen: { value: 0.0057 },
  uRain: { value: 1 },
  uRear: { value: false },
  uWet: { value: 1 },
  uOpen: { value: 0.6 },
  tRefl: { value: null },
  tCabinView: { value: null },
  uReflMat: { value: new THREE.Matrix4() },
  uReflPx: { value: new THREE.Vector2(1 / 512, 1 / 256) },
  uBridge: { value: new THREE.Vector2(-10, -10) },
  uWorldToCar: { value: new THREE.Matrix4() },
  uLeftHand: { value: new THREE.Vector3() },
  uRightHand: { value: new THREE.Vector3() },
  uHelmet: { value: new THREE.Vector3() },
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
  c = mix(c, uGround*1.6, 1.0 - smoothstep(-0.16, 0.02, t));
  return c;
}
float dapple(vec3 wp){
  vec2 q = wp.xz*0.18 + vec2(uTime*0.045, uTime*0.027);
  return smoothstep(0.38, 0.72, fbm(q) + 0.12*sin(uTime*0.7 + wp.x*0.3));
}
// Short-range air perspective through the trees. The more distant hills
// carry their own lighting and atmosphere beyond the stage geometry.
vec3 fogApply(vec3 c, vec3 wp){
  vec3 v = wp - cameraPosition; float dist = length(v);
  float optical = max(0.,dist - 5.)*uFogDen;
  float height = smoothstep(0.0, 21.0, v.y);
  float extinction = optical*(0.65*optical + 0.19);
  float facing = max(dot(normalize(v),uSunDir),0.0);
  vec3 fc = uFogCol*(0.78 + 0.22*uOpen + 0.11*height + 0.14*facing*facing);
  return mix(c, fc, 1.0-exp(-extinction));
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
  p += 0.16*smoothstep(1.8, 3.4, ad) + 0.1*exp(-pow(abs(ad - 1.0)/0.4, 2.0));
  return smoothstep(0.8, 0.9, p)*(1.0 - smoothstep(4.2, 4.8, ad));
}
`;

export const REFL = /* glsl */`
uniform sampler2D tRefl; uniform bool uRear; uniform mat4 uReflMat; uniform vec2 uReflPx;
vec3 reflSample(vec3 wp, vec3 n, float rough, vec3 V){
  // Rear view and the planar pass itself cannot sample the forward mirror.
  if (uRear) return mix(uGround,uFogCol,0.60);
  vec4 c = uReflMat*vec4(wp, 1.0); vec2 uv = c.xy/c.w;
  vec3 slope = mat3(viewMatrix)*(n-vec3(0.0,1.0,0.0));
  uv += vec2(slope.x, -slope.z)*(0.065 + rough*0.18);
  // vertical streak blur: wet asphalt stretches reflections along the view direction
  float r = 0.6 + rough*0.030/uReflPx.y;
  vec3 s = texture(tRefl, uv).rgb*0.3;
  s += (texture(tRefl, uv + vec2(0.0, uReflPx.y*r*1.5)).rgb + texture(tRefl, uv - vec2(0.0, uReflPx.y*r*1.5)).rgb)*0.17;
  s += (texture(tRefl, uv + vec2(0.0, uReflPx.y*r*3.5)).rgb + texture(tRefl, uv - vec2(0.0, uReflPx.y*r*3.5)).rgb)*0.11;
  s += (texture(tRefl, uv + vec2(uReflPx.x*r*0.6, 0.0)).rgb + texture(tRefl, uv - vec2(uReflPx.x*r*0.6, 0.0)).rgb)*0.07;
  float e = smoothstep(0.0, 0.04, uv.x)*(1.0-smoothstep(0.96, 1.0, uv.x))*smoothstep(0.0, 0.04, uv.y)*(1.0-smoothstep(0.96, 1.0, uv.y));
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
      float ring = sin((d - r)*34.0)*(1.0-smoothstep(0.0, 0.14, abs(d - r)))*(1.0 - t)*(1.0 - t);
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
        // Compact aggregate and faded binder. Different physical scales for
        // the old splits, fine grains and patches keep a long straight from tiling.
        vec2 road = vec2(vD,vS);
        vec2 uv = road / 6.4 + vec2(0.5,0.0);
        uv.x += 0.10*vnoise(road*vec2(0.45,0.21));
        vec3 aggregate = texture(tAlb, uv).rgb;
        float micro = texture(tAlb, road.yx/2.1).g;
        float grain = dot(aggregate,vec3(0.24,0.62,0.14));
        vec3 tn = texture(tNrm, uv).xyz*2.0 - 1.0;
        float rg = texture(tRgh, uv).r;
        float macroWear = vnoise(road*vec2(0.86,0.22));
        float stone = clamp(0.67 + 5.6*grain + 2.8*micro,0.68,1.34);
        float damp = smoothstep(0.30,0.78, 0.45*macroWear + 0.55*vnoise(road*vec2(2.8,0.69)));
        float cracking = 1.0-smoothstep(0.002,0.015,grain);
        vec3 alb = vec3(0.131,0.132,0.13)*stone*(1.0-0.29*cracking-0.20*damp);
        // Ragged gravel wash flares into the bends and transitions to moss
        // underneath the rooted verge. The shoulder has no mirror response.
        float fines = vnoise(road*vec2(16.0,10.0));
        float edge = ad+(macroWear-0.5)*0.62+(fines-0.5)*0.35+(micro-0.035)*0.85;
        float sh = smoothstep(3.39,3.91,edge);
        vec2 nuv = vWP.xz*0.46;
        vec3 needles = texture(tNeed,nuv).rgb;
        vec3 nn = texture(tNeedN,nuv).xyz*2.0-1.0;
        float moss = smoothstep(3.95,4.75,edge);
        vec3 silt = vec3(0.19,0.151,0.091)*(0.35+fines*0.6) + needles*0.48;
        vec3 bank = mix(silt,vec3(0.025,0.031,0.013)*(0.45+3.8*needles.g+macroWear),moss);
        alb = mix(alb,bank,sh);
        // Two interrupted compressed paths, feathered to subpixel widths.
        float trackD = abs(vD + 0.13*sin(vS*0.081) + 0.18*sin(vS*0.037));
        float rut = abs(trackD - 0.92);
        float wear = (1.0-smoothstep(0.032,0.24,rut+0.11*(fines-0.5)))*(0.25+0.70*macroWear);
        // A discontinuous split in the old binder and the darker repaired
        // sections of it. Keep subpixel seams from sparkling on a straight.
        float split = vD + 1.65 - 0.52*vnoise(vec2(vS*0.25,2.1))
                      + 0.109*vnoise(vec2(vS*1.85,0.4)) + 0.045*(fines-0.5);
        float width = clamp(fwidth(split),0.006,0.18);
        float crack = (1.0-smoothstep(0.,width+0.007,abs(split)))*min(1.,0.013/width);
        float seal = (1.0-smoothstep(0.021,0.07,abs(split)))*smoothstep(0.48,0.64,vnoise(vec2(vS*0.21,23.2)));
        float trk = (wear + 0.79*seal)*(1.0-sh);
        alb *= 1.0-0.75*crack;
        float pud = puddle(vS,vD)*uWet*(1.0-sh);
        // Break the margins into smaller wet pockets inside the physics mask.
        pud *= smoothstep(0.14,0.64,0.35*macroWear+0.44*fines+0.52*rg);
        tn = mix(tn,nn,sh);
        rg = clamp(0.54 + 0.18*(rg - 0.5) - 0.14*damp - 0.075*trk,0.25,0.67);
        bool deck = vS > uBridge.x && vS < uBridge.y && ad < 5.45;
        if (deck){
          float pl = fract(vS*3.2); float id = floor(vS*3.2);
          float plank = smoothstep(0.0, 0.07, pl)*(1.0-smoothstep(0.93,1.0,pl));
          float grain = vnoise(vec2(vD*1.5 + id*13.0, vS*60.0));
          alb = vec3(0.105, 0.073, 0.048)*(0.7 + 0.5*hash12(vec2(id, 2.0)))*(0.7 + 0.5*grain)*mix(0.17, 1.0, plank);
          alb *= 1.0-0.59*smoothstep(3.8,4.95,ad);
          rg = 0.45; tn = vec3(0.0, (1.0 - plank)*0.8*sign(pl - 0.5), 1.0); pud *= 0.15; trk *= 0.4; sh = 0.0;
        }
        alb *= 1.0-uWet*(0.24+0.61*min(1.,trk)+0.08*pud);
        rg = mix(rg,0.095,pud);
        vec3 N = normalize(vN), Tg = normalize(vT-N*dot(vT,N)), Bt = cross(Tg,N);
        float viewDist = distance(vWP,cameraPosition);
        float detail = 1.0-smoothstep(12.0,39.0,viewDist);
        vec3 n = normalize(N+(Bt*tn.x+Tg*tn.y)*mix(0.11,0.36,sh)*(1.0-0.80*pud));
        vec2 rp = vec2(0.0);
        if (detail > 0.0 && pud > 0.01) rp = ripples(vWP.xz)*detail*pud*uRain*0.21;
        n = normalize(n+vec3(rp.x,0.0,rp.y));
        vec3 V = normalize(cameraPosition-vWP);
        float NoV = clamp(dot(N,V),0.0,1.0);
        float F = 0.027+0.973*pow(1.0-NoV,5.0);
        float shelter = mix(1.0,0.45,smoothstep(2.8,5.25,edge));
        float light = (0.60 + 0.40*vnoise(vWP.xz*0.078))*shelter;
        vec3 diff = overcast(alb, n,light,0.22*dapple(vWP)) + alb*headlight(vWP,n);
        vec3 refl = reflSample(vWP,n,rg,V);
        // Wet microfacets scatter a wide, sky-coloured lobe. Standing water
        // receives a narrower, much stronger image of the actual canopy.
        float polish = 0.095 + 0.11*damp;
        float spec = F*mix(polish,0.57,pud)*uWet*(1.0-sh);
        // The rough water film integrates more of the bright gap between the
        // tree lines than the single planar sample. Stretch it in the wheel ruts.
        float opening = pow(max(0.0,dot(-V,Tg)),21.0);
        float streak = vnoise(road*vec2(18.0,1.3) + 2.2*tn.xy);
        float basin = vnoise(road*vec2(2.85,0.094)+vec2(0.5*fines,4.3));
        float film = smoothstep(0.54,0.89,0.11*damp + 0.25*streak + 0.48*basin + 0.21*wear + 0.18*pud);
        if (deck) film = 0.12*streak;
        vec3 skylight = uSkyHor*(0.50+0.53*uOpen)*opening;
        refl += skylight*(0.05+0.68*film+0.03*pud);
        spec += 0.78*F*film*detail*(1.0-sh)*uWet;
        vec3 scatter = uSkyHor*(0.016+0.045*F)*(0.58+0.42*uOpen)*light*(1.0-sh)*uWet;
        vec3 col = mix(diff+scatter*(1.0-0.6*trk),refl,min(0.94,spec));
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
        vec3 cMoss = vec3(0.04, 0.074, 0.022)*(0.6 + 0.8*vnoise(p*3.5));
        vec3 floorC = mix(tx, tx2, 0.35);
        vec3 alb = mix(floorC, cMoss*(0.6 + 2.0*tx.g), smoothstep(0.25, 0.68, m)*0.93);
        alb = mix(alb, alb*vec3(0.85, 1.15, 0.7), (1.0 - smoothstep(5.6, 6.4, ad))*0.6);
        float slope = 1.0 - N.y;
        alb = mix(alb, vec3(0.11, 0.09, 0.07)*(0.7 + 0.6*vnoise(p*2.0 + vWP.y)), smoothstep(0.35, 0.6, slope)*0.7);
        float ditch = 1.0 - smoothstep(0.3, 1.4, abs(ad - 7.6));
        alb = mix(alb, tx*vec3(0.45, 0.4, 0.35), ditch*0.85);
        float water = ditch*smoothstep(0.45, 0.6, vnoise(vec2(vS*0.12, sign(vD)*5.0)))*(1.0-smoothstep(0.4, 0.9, abs(ad - 7.6)));
        float ao = mix(0.68, 0.32, smoothstep(5.5, 14.0, ad))*vShade;
        vec3 tn = texture(tNeedN, p*0.33).xyz*2.0 - 1.0;
        vec3 n = normalize(N + vec3(tn.x, 0.0, tn.y)*0.6);
        if (water > 0.01){ vec2 rp = ripples(p)*water; n = normalize(N + vec3(rp.x, 0.0, rp.y)); }
        vec3 col = overcast(alb*mix(1.0, 0.55, uWet), n, ao, dapple(vWP)*0.35*vShade) + alb*headlight(vWP, n)*0.6;
        vec3 V = normalize(cameraPosition - vWP); float F = 0.03 + 0.97*pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
        col += skyCol(reflect(-V, n))*F*0.007*uWet*ao;
        if (water > 0.01) col = mix(col, reflSample(vWP, n, 0.05, V), min(1.0,F+0.12)*water);
        gl_FragColor = vec4(fogApply(col, vWP), 1.0);
      }`,
  });
}

// ---------- 2. conifers (instanced boughs, bark, young trees and arched limbs) ----------
export function treeMaterial(tex, crowns, range, samples, alder = null) {
  return new THREE.ShaderMaterial({
    defines: alder ? { ALDER: 1 } : {},
    uniforms: { ...U, uRange: { value: range }, uSamples: { value: samples },
      tFol: { value: alder || tex.foliage }, tCrowns: { value: crowns },
      tBark: { value: tex.barkA }, tBarkN: { value: tex.barkN } },
    side: THREE.DoubleSide, alphaToCoverage: true,
    vertexShader: /* glsl */`
      uniform float uTime, uRange;
      attribute float aKind;
      varying vec3 vWP, vN; varying vec2 vUv; varying float vKind, vH, vTint, vSun, vFade;
      void main(){
        vec3 base = instanceMatrix[3].xyz;
        vec3 p = position;
        vFade = smoothstep(uRange*0.77,uRange-2.,distance(cameraPosition.xz,base.xz));
        if (vFade >= 1.) { gl_Position = vec4(0.,0.,2.,1.); return; }
        vTint = fract(sin(dot(base.xz, vec2(12.9898, 78.233)))*43758.5453);
        bool limb = (aKind > 1.1 && aKind < 1.5) || (aKind > 0.1 && aKind < 0.5);
        float lever = limb ? p.x*p.x : p.y*p.y;
        if (limb) p.yz += vec2(0.12,0.32)*(vTint-0.5)*lever;
        float sw = sin(uTime*0.8 + base.x*0.07 + base.z*0.05)*0.012 + sin(uTime*2.1 + base.x*0.9)*0.003;
        vec4 wp = modelMatrix*instanceMatrix*vec4(p, 1.0);
        float height = length(instanceMatrix[1].xyz);
        wp.xz += vec2(1.0, 0.6)*sw*lever*height;
        vWP = wp.xyz; vUv = uv; vKind = aKind; vH = limb ? 0.46 : position.y;
        vN = normalize(mat3(modelMatrix*instanceMatrix)*normal);
        if (aKind > 1.5) vUv.x = (floor(vTint*4.)+uv.x)*0.25;
        vSun = 0.53 + 0.19*sin(dot(vWP.xz, vec2(0.31, 0.18))) + 0.25*sin(dot(vWP.xz, vec2(0.13,-0.31)) + 0.7*vWP.y);
        gl_Position = projectionMatrix*viewMatrix*wp;
      }`,
    fragmentShader: COMMON + /* glsl */`
      uniform sampler2D tFol, tCrowns, tBark, tBarkN;
      uniform bool uRear;
      uniform float uSamples;
      varying vec3 vWP, vN; varying vec2 vUv; varying float vKind, vH, vTint, vSun, vFade;
      void main(){
        vec3 col;
        float coverage = 1.0;
        vec3 V = normalize(cameraPosition - vWP);
        if (vKind < 0.5){
          vec2 buv = vUv*vec2(1.0, 9.0) + vTint;
          vec3 alb = texture(tBark, buv).rgb*mix(0.58, 1.05, vTint);
          vec3 tn = texture(tBarkN, buv).xyz*2.0 - 1.0;
          vec3 n = perturbN(normalize(vN), vWP, buv, normalize(tn*vec3(0.5, 0.5, 1.0)));
          float wetStreak = smoothstep(0.36, 0.85, vnoise(vec2(vUv.x*20.0, vUv.y*3.0)));
          alb *= mix(1.0, 0.68, wetStreak);
          float ao = mix(0.14, 0.83, smoothstep(0.0, 0.18, vH))*vSun;
          col = overcast(alb, n, ao, 0.18*vSun) + alb*headlight(vWP, n);
          col += uSkyTop*pow(1.0 - max(0.0,dot(n,V)), 3.0)*0.018*wetStreak*ao;
        } else {
          bool core = vKind > 1.5;
          vec4 t = core ? texture(tCrowns,vUv) : texture(tFol,vUv);
          if (t.a < 0.28) discard;
          coverage = smoothstep(0.28,0.76,t.a);
          vec3 n = normalize(vN);
          #ifdef ALDER
            vec3 tint = mix(vec3(0.038,0.076,0.026),vec3(0.105,0.136,0.046),vTint);
            tint = mix(tint,vec3(0.265,0.136,0.041),smoothstep(0.875,0.98,vTint));
            vec3 alb = tint * (0.07 + t.g*1.32);
            float ao = mix(0.12,1.,smoothstep(0.16,0.81,vUv.x))*(0.3 + vH)*(0.12 + 0.95*vSun);
          #else
            vec3 tint = mix(vec3(0.21,0.38,0.39), vec3(0.49,0.52,0.27), vTint);
            vec3 alb = core ? mix(vec3(0.022,0.062,0.048),vec3(0.061,0.095,0.039),vTint)*(0.28+1.45*t.r)
                            : (0.012 + min(t.rgb, vec3(0.48))) * tint;
            float tip = core ? 0.78 : mix(0.25,1.0,smoothstep(0.0,0.39,vUv.x));
            float ao = tip * (0.36 + 0.85*vH) * (0.1+0.94*vSun);
          #endif
          // Broad lighting wraps around a spray of needles rather than
          // popping between the front/back normals of its individual folds.
          float back = max(0.0,dot(-V,uSunDir));
          col = overcast(alb, n, ao, 0.35*ao);
          col += uSkyTop*alb*ao*vec3(0.99,1.0,0.54)*back*back;
        }
        // Fade a tree before its cell retires. Use the available MSAA
        // samples for coverage, dithering only the last partial sample.
        if (vFade > 0.) {
          float samples = uRear ? 1. : max(1.,uSamples);
          float keep = floor((1.-vFade)*samples+hash12(floor(gl_FragCoord.xy)));
          if (keep < 1.) discard;
          coverage = min(coverage,keep/samples);
        }
        gl_FragColor = vec4(fogApply(col*vec3(0.78,0.80,0.71), vWP), coverage);
      }`,
  });
}

// ---------- generic lit world props (logs, rocks, posts, chevrons, rails, ferns) ----------
export function propMaterial(o = {}) {
  const defines = {};
  if (o.map) defines.USE_MAP_ = 1; if (o.rock) defines.ROCK = 1; if (o.alpha) defines.ALPHA = 1; if (o.grass) defines.GRASS = 1; if (o.retro) defines.RETRO = 1;
  return new THREE.ShaderMaterial({
    defines, side: o.alpha ? THREE.DoubleSide : THREE.FrontSide, alphaToCoverage: !!o.alpha,
    uniforms: { ...U, map: { value: o.map || null }, uColor: { value: new THREE.Color(o.color ?? 0xffffff) }, uRep: { value: new THREE.Vector2(...(o.rep || [1, 1])) }, uRough: { value: o.rough ?? 0.7 } },
    vertexShader: /* glsl */`
      uniform float uTime;
      varying vec3 vWP, vN, vOP; varying vec2 vUv; varying float vTint, vColony;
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
          vColony = 0.5 + sin(dot(m[3].xz,vec2(0.53,0.16)))*0.24 + sin(dot(m[3].xz,vec2(0.88,-0.47)))*0.26;
          p *= 1.0 - smoothstep(42.0, 64.0, distance(cameraPosition.xz, m[3].xz));
        #endif
        vec4 wp = m*vec4(p, 1.0);
        #ifdef ALPHA
          float gust = sin(uTime*1.7 + dot(m[3].xz, vec2(0.47, 0.23))) + 0.4*sin(uTime*3.4 + vTint*5.0);
          wp.xz += vec2(0.065,0.024)*gust*p.y*p.y;
        #endif
        vWP = wp.xyz; vOP = position; vUv = uv;
        vN = normalize(mat3(m)*normal);
        gl_Position = projectionMatrix*viewMatrix*wp;
      }`,
    fragmentShader: COMMON + /* glsl */`
      uniform sampler2D map; uniform vec3 uColor; uniform vec2 uRep; uniform float uRough;
      varying vec3 vWP, vN, vOP; varying vec2 vUv; varying float vTint, vColony;
      void main(){
        vec3 n = normalize(vN);
        vec3 alb = uColor;
        #ifdef USE_MAP_
          vec4 t = texture(map, vUv*uRep);
          #ifdef ALPHA
            if (t.a < 0.24) discard;
            float coverage = smoothstep(0.24,0.66,t.a);
            float straw = smoothstep(0.67,0.92,vColony*0.81 + vTint*0.28);
            #ifdef GRASS
              vec3 low = vec3(0.065,0.087,0.026), high = vec3(0.23,0.16,0.072);
              float tip = smoothstep(0.0,0.37,vOP.y);
              float light = clamp(t.g*2.9,0.40,1.6);
            #else
              vec3 low = vec3(0.055,0.095,0.032), high = vec3(0.17,0.14,0.048);
              float tip = smoothstep(0.0,0.87,(vUv.x-0.5)*2.0);
              float light = clamp(t.g*4.6,0.28,1.45);
            #endif
            alb = mix(low,high,straw)*light*mix(0.66,1.12,vTint);
            float ao = 0.1 + 0.74*tip;
            vec3 leaves = overcast(alb,n,ao,0.4*ao) + alb*headlight(vWP,n)*0.5;
            gl_FragColor = vec4(fogApply(leaves*0.76,vWP),coverage);
            return;
          #else
            alb *= t.rgb;
          #endif
        #endif
        #ifdef ROCK
          float r = vnoise(vOP.xz*3.0 + vOP.y*2.0)*0.5 + vnoise(vOP.xy*9.0)*0.3 + vnoise(vOP.yz*20.0)*0.2;
          alb = mix(vec3(0.033, 0.035, 0.03), vec3(0.12, 0.11, 0.095), r);
          float moss = smoothstep(0.2, 0.7, n.y + (vnoise(vWP.xz*2.0) - 0.5)*0.8);
          alb = mix(alb, vec3(0.045, 0.063, 0.025)*(0.7 + 0.6*r), moss);
        #endif
        alb *= mix(0.85, 1.15, vTint);
        vec3 col = overcast(alb*mix(1.0, 0.7, uWet), n, 0.85, 0.4*dapple(vWP));
        vec3 V = normalize(cameraPosition - vWP);
        float F = 0.04 + 0.96*pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
        vec3 R = reflect(-V, n);
        #ifndef ALPHA
        col += skyCol(R)*F*(1.0 - uRough)*0.17*uWet;
        #endif
        #ifdef RETRO
          col += alb*1.1*pow(clamp(dot(n, V), 0.0, 1.0), 4.0);
        #endif
        gl_FragColor = vec4(fogApply(col, vWP), 1.0);
      }`,
  });
}

// ---------- moving storm clouds behind the mountain geometry ----------
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U }, side: THREE.BackSide, depthWrite: false,
    vertexShader: /* glsl */`varying vec3 vWP; void main(){ vec4 wp = modelMatrix*vec4(position, 1.0); vWP = wp.xyz; gl_Position = projectionMatrix*viewMatrix*wp; gl_Position.z = gl_Position.w; }`,
    fragmentShader: COMMON + /* glsl */`
      varying vec3 vWP;
      void main(){
        vec3 d = normalize(vWP - cameraPosition);
        vec3 c = skyCol(d);
        if (d.y > -0.05){
          vec2 q = d.xz/(max(d.y, 0.0) + 0.15);
          vec2 w = vec2(uTime*0.012, uTime*0.005);
          float cl = fbm(q*0.45 + w)*0.6 + fbm(q*1.5 - w*1.6)*0.4;
          c *= mix(0.91, 0.39, smoothstep(0.26, 0.74, cl));
        }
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
  const defines = {}; if (o.map) defines.USE_MAP_ = 1; if (o.nmap) defines.USE_NMAP = 1; if (o.emap) defines.USE_EMAP = 1; if (o.direct) defines.MAP_DIRECT = 1; if (o.lacquer) defines.LACQUER = 1;
  if (o.ink) defines.GLOVE_INK = 1;
  return new THREE.ShaderMaterial({
    defines, side: o.side ?? THREE.DoubleSide, transparent: !!o.transparent,
    uniforms: { ...U, ink: { value: o.ink || null }, map: { value: o.map || null }, nmap: { value: o.nmap || null }, emap: { value: o.emap || null },
      uColor: { value: new THREE.Color(o.color ?? 0x222222) }, uEmissive: { value: new THREE.Color(o.emissive ?? 0x000000) },
      uRough: { value: o.rough ?? 0.8 }, uMetal: { value: o.metal ?? 0 }, uRep: { value: new THREE.Vector2(...(o.rep || [1, 1])) }, uNs: { value: o.ns ?? 1 },
      uSheen: { value: o.sheen ?? 0 }, uMapAmt: { value: o.mapAmt ?? 1 }, uAO: { value: o.ao ?? 1 } },
    vertexShader: /* glsl */`
      uniform mat4 uWorldToCar;
      varying vec3 vWP, vN, vCP; varying vec2 vUv;
      #ifdef GLOVE_INK
        attribute vec2 inkUV;
        varying vec2 vInk;
      #endif
      void main(){
        #ifdef GLOVE_INK
          vInk = inkUV;
        #endif
        vec4 wp = modelMatrix*vec4(position, 1.0); vWP = wp.xyz; vCP = (uWorldToCar*wp).xyz; vN = normalize((normalMatrix*normal)*mat3(viewMatrix)); vUv = uv;
        gl_Position = projectionMatrix*(modelViewMatrix*vec4(position,1.0)); }`,
    fragmentShader: COMMON + /* glsl */`
      uniform sampler2D map, nmap, emap, tCabinView; uniform mat4 uWorldToCar; uniform vec3 uColor, uEmissive, uCabinDir; uniform float uRough, uMetal, uNs, uSheen, uMapAmt, uAO; uniform vec2 uRep;
      varying vec3 vWP, vN, vCP; varying vec2 vUv;
      uniform vec3 uLeftHand, uRightHand, uHelmet;
      #ifdef GLOVE_INK
        uniform sampler2D ink;
        varying vec2 vInk;
      #endif

      // Approximate solid angle of nearby forms facing the surface. Account
      // for the moving hands and helmet even when they're outside the crop.
      float block(vec3 N, vec3 centre, float radius){
        vec3 v = centre - vCP;
        float inv = inversesqrt(max(0.00001, dot(v,v)));
        float coverage = min(1.,radius*inv);
        return coverage*coverage*smoothstep(-0.24,0.8,dot(N,v)*inv);
      }
      float aperture(vec2 p, vec2 halfSize, float blur){
        vec2 edge = halfSize - abs(p);
        return smoothstep(-blur,blur,edge.x)*smoothstep(-blur,blur,edge.y);
      }
      void main(){
        vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
        vec2 uv = vUv*uRep;
        vec3 alb = uColor; float rough = uRough;
        #ifdef USE_MAP_
          vec3 tx = texture(map, uv).rgb, avg = textureLod(map, vec2(0.5), 12.0).rgb + 0.004;
          vec3 det = clamp(tx/avg, vec3(0.32), vec3(1.82));
          #ifdef MAP_DIRECT
            det = tx;
          #else
            rough = clamp(rough - (dot(det, vec3(0.333)) - 1.0)*0.15*uMapAmt, 0.03, 1.0);
          #endif
          alb *= mix(vec3(1.0), det, uMapAmt);
        #endif
        #ifdef USE_NMAP
          vec3 tn = texture(nmap, uv).xyz*2.0 - 1.0; tn.xy *= uNs*0.56;
          n = perturbN(n, vWP, uv, normalize(tn));
        #endif
        #ifdef GLOVE_INK
          vec4 print = texture(ink,vInk);
          alb = mix(alb,print.rgb*(0.77+alb*0.5),print.a);
          rough = mix(rough,0.56,print.a);
        #endif
        // Integrate a broad windshield, open side lights and reflected light off
        // the charcoal trim. Window positions stay fixed in the car through turns.
        vec3 V = normalize(cameraPosition - vWP);
        vec3 N = mat3(uWorldToCar)*n;
        vec3 R = mat3(uWorldToCar)*reflect(-V, n);
        vec3 sky = uSkyTop*(0.32 + 0.90*uOpen);
        float height = smoothstep(0.38, 0.98, vCP.y);
        float cowl = 1.0 - smoothstep(0.34, 0.54, -vCP.z)*(1.0-smoothstep(0.6, 0.91, vCP.y));
        float cabin = smoothstep(-0.42, 0.55, vCP.z);
        float ao = (0.22+0.78*height)*(0.55+0.45*cowl)*(1.0-0.48*cabin)*uAO;
        float edge = smoothstep(0.53, 0.78, abs(vCP.x));
        ao *= 1.0 - 0.40*edge;
        // Shadow of the base seal and the two tube seats on top of the dash.
        float ledge = smoothstep(0.72,0.86,vCP.y)*(1.0-smoothstep(0.88,0.97,vCP.y));
        float seat = distance(vec2(abs(vCP.x),vCP.z),vec2(0.69,-0.89));
        ao *= 1.0-ledge*(0.40*(1.0-smoothstep(0.02,0.12,seat))+0.50*smoothstep(0.91,1.04,-vCP.z));
        float shade = block(N,uLeftHand,0.051)+block(N,uRightHand,0.051)
          + block(N,uHelmet,0.148)+block(N,vec3(-0.37,0.91,-0.415),0.079);
        ao *= max(0.36,1.-0.63*shade);
        // Overcast fill, brighter at the header and side openings, with
        // softer, warmer light returning from the lower half of the cabin.
        float up = max(0.0, N.y);
        float wrap = clamp(0.39 + 0.61*dot(n, uCabinDir), 0.0, 1.0);
        float side = max(0.0, abs(N.x)*0.82+N.y*0.32);
        float skylight = smoothstep(0.78,1.20,vCP.y);
        // Cool shafts of skylight through breaks in the trees slide over
        // the nearest surfaces as the car passes the same world-space canopy.
        float canopy = (dapple(vWP)-0.5)*(1.-0.68*uOpen);
        float sideKey = (0.23 + 0.24*skylight)*(1.+0.65*canopy);
        sky *= 1.0 + 0.26*canopy;
        vec3 irr = sky*(0.051 + 0.51*wrap*wrap + 0.25*up + sideKey*side*side);
        irr += vec3(0.041,0.038,0.031)*(1.0-up);
        vec3 diff = alb*irr*ao;

        float NoV = clamp(dot(n, V), 0.0, 1.0);
        vec3 F0 = mix(vec3(0.036), alb, uMetal);
        vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0)*pow(1.0 - NoV, 5.0);
        float gloss = pow(1.0 - rough, 2.0);
        // Parallax-correct reflections. Intersect the reflected ray with the
        // raked windscreen and a side pane, then soften by angular roughness.
        float blur = 0.009 + 0.58*rough*rough;
        float slope = 1.43*R.y-R.z;
        float tf = max(0.02, vCP.z+1.06-1.43*(vCP.y-0.878))/max(slope,0.01);
        vec3 front = vCP+tf*R;
        float windscreen = aperture(front.xy-vec2(0.,1.14),vec2(0.685,0.26),
          blur*(0.27+tf))*smoothstep(0.01,0.12,slope);
        float ts = max(0.015,0.76-sign(R.x)*vCP.x)/max(0.01,abs(R.x));
        vec3 pane = vCP+ts*R;
        float windows = aperture(pane.zy-vec2(0.02,1.16),vec2(0.81,0.218),
          (0.033+blur)*(0.28+ts))*smoothstep(0.025,0.19,abs(R.x));
        windows *= smoothstep(-0.86,-0.78,pane.z-1.3*(pane.y-0.94));
        float rear = aperture(R.xy-vec2(0.,0.06),vec2(0.30,0.094),blur)*smoothstep(0.7,0.94,R.z);
        float panel = 0.36*windows + 0.78*windscreen + 0.095*rear;
        vec3 env = vec3(0.015,0.016,0.017) + sky*(panel+0.042*max(0.,R.y));
        #ifdef LACQUER
          // Helmet clear coat and smoke-tinted visor share the moving stage.
          // Off-axis light is broad, with a narrow catch along the roof seal.
          vec2 viewUV = clamp(vec2(0.5+0.63*front.x,0.49+1.52*(front.y-1.14)),0.025,0.975);
          float glass = 1.0-smoothstep(0.11,0.19,uRough);
          vec2 smear = vec2(0.012,0.022)*(1.-glass*0.86);
          vec3 stage = texture(tCabinView,viewUV).rgb*0.40;
          stage += texture(tCabinView,viewUV+smear).rgb*0.30;
          stage += texture(tCabinView,viewUV-smear).rgb*0.30;
          float trim = smoothstep(1.20,1.41,pane.y+0.04*pane.z);
          vec2 sideUV = vec2(0.5+sign(R.x)*0.42+0.04*pane.z,clamp(0.46+0.75*(pane.y-1.1),0.16,0.92));
          vec3 trees = 0.5*(texture(tCabinView,sideUV).rgb+texture(tCabinView,sideUV+0.035).rgb);
          env = mix(env*(0.65+0.65*trim),stage*(1.65+glass*3.35)+0.037*sky,windscreen);
          env += (sky*(0.19+1.12*trim)+trees*1.15)*windows;
        #endif
        vec3 spec = F*env*ao*(0.13+1.15*gloss);
        spec += F*sky*ao*pow(max(dot(R,vec3(0.0,0.55,-0.83)),0.0),6.0+72.0*gloss)*(0.10+0.84*gloss);
        float sheen = pow(1.0 - NoV, 3.0)*uSheen;
        vec3 col = diff*(1.0-uMetal*0.86) + spec + sky*ao*sheen*(0.039+0.066*wrap)*(0.36+alb) + uEmissive;
        #ifdef USE_EMAP
          col += texture(emap, vUv).rgb*1.6;
        #endif
        gl_FragColor = vec4(col, 0.0);
      }`,
  });
}

// ---------- 3. curved windshield, single rally wiper, refractive rain ----------
// Distances on the glass are metres. A is the linkage angle read by the existing
// audio transitions. PARK + SWEEP * linkage/A gives the actual blade angle.
export const GLASS = {
  W: 1.4, H: 0.9, pivot: [-0.043, -0.024], root: 0.072, tip: 0.723,
  PARK: 0.045, SWEEP: 2.565, A: 1.78, T: 1.64, TU: 0.6, TD: 0.6,
};

// A pinched, irregular outline for the fine condensation between larger moving
// drops. Fade subpixel beads with distance instead of letting them blink on/off.
const BEADS = /* glsl */`
vec3 beads(vec2 p, float age, float seed, float footprint, float drift) {
  vec2 cell = floor(p), h = hash22(cell + seed);
  vec2 q = fract(p) - (0.27 + 0.46*hash22(cell + seed + 8.13));
  q.x += q.y*((h.x - 0.5)*0.57+drift*h.y);
  q.y *= 0.78 + 0.29*h.x;
  float r = 0.089 + 0.145*h.y*h.y;
  q.x *= 1.0 + q.y*(h.x-0.5)*3.2;
  float edge = max(0.035, footprint*0.48);
  float m = 1.0 - smoothstep(r-edge, r+edge, length(q));
  m *= 1.0 - smoothstep(0.37,0.5,max(abs(fract(p.x)-0.5),abs(fract(p.y)-0.5)));
  float birth = 0.10 + h.x*4.3;
  m *= smoothstep(birth, birth+0.09, age)*smoothstep(0.18, 0.45, h.y);
  m *= min(1.0, r/max(0.002, edge));
  return vec3(clamp(q/r, -1.0, 1.0)*m, m);
}
`;

export function glassMaterial(tDrops) {
  const G = GLASS, f = (x) => x.toFixed(5);
  return new THREE.ShaderMaterial({
    uniforms: { ...U, tOutside: { value: null }, tDrops: { value: tDrops }, uRes: { value: new THREE.Vector2(1, 1) },
      uWT: { value: 0 }, uBlade: { value: 0 }, uCycle: { value: 0 }, uMist: { value: 1 }, uSpeed: { value: 0 } },
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`,
    fragmentShader: COMMON + BEADS + /* glsl */`
      uniform sampler2D tOutside, tDrops;
      uniform vec2 uRes;
      uniform float uWT, uBlade, uCycle, uMist, uSpeed;
      varying vec2 vUv;
      void main(){
        vec2 suv = gl_FragCoord.xy/uRes;
        vec2 aspect = vec2(uRes.y/uRes.x, 1.0);
        vec2 g = vec2((vUv.x - 0.5)*${f(G.W)}, vUv.y*${f(G.H)});
        float footprint = max(length(dFdx(g)),length(dFdy(g)));

        // Invert the same cosine motor curve used by Rain. The wipe boundary
        // rolls off at the tip where the blade sheds the last of the water.
        vec2 q = g - vec2(${f(G.pivot[0])}, ${f(G.pivot[1])});
        float r = length(q), phi = atan(q.y,q.x) - ${f(G.PARK)};
        float stroke = acos(clamp(1.0 - 2.0*phi/${f(G.SWEEP)}, -1.0, 1.0))/3.14159265;
        float up = ${f(G.TU)}*stroke, down = ${f(G.TU)} + ${f(G.TD)}*(1.0 - stroke);
        float age = uWT >= down ? uWT-down : (uWT >= up ? uWT-up : uWT+${f(G.T)}-down);
        float reach = min(min(${f(G.tip)} - r, r - ${f(G.root)}), min(phi, ${f(G.SWEEP)}-phi)*r);
        float swept = smoothstep(-0.008,0.006,reach);
        float filmAge = mix(8.0,age,swept);
        vec2 normal = q/max(r,0.001);
        float bladeD = (phi-uBlade)*r*sign(${f(G.TU)}-uWT);
        float pile = (1.0-smoothstep(0.001,0.006,abs(bladeD-0.006)))*swept;
        pile *= smoothstep(0.1,0.55,r)*smoothstep(0.2,0.64,vnoise(g*140.0));
        float track = vnoise(vec2(r*224.0,phi*1.7)) - 0.5;
        float film = exp(-filmAge*3.5)*swept;
        float ridge = (1.0-smoothstep(0.001,0.009,abs(reach)))*smoothstep(0.1,0.6,vnoise(g*64.0));

        // Unwiped water gets caught against the frame. The pressure gradient
        // behind the blade makes broad streaks which evaporate more slowly.
        float wind = smoothstep(6.0,35.0,uSpeed);
        vec2 run = vec2(g.x*(1.0-0.47*g.y),g.y);
        float runoff = vnoise(run*vec2(63.0,14.0));
        float streak = smoothstep(0.52,0.88,runoff)*(1.0-swept)*wind*uRain;
        // Streamlets wash gaps in the mist. Only reseed the swept region
        // when the blade clears it, never while existing beads are visible.
        float dropAge = max(0.,filmAge-0.22)*(0.5+wind*0.42)*uMist*smoothstep(0.15,0.68,runoff);
        float cycle = step(0.006,reach)*mod(uCycle-(uWT < up ? 1.0 : 0.0),128.0);
        vec3 fine = beads(g*52.0,dropAge,4.0+cycle,footprint*52.0,-g.x*wind);
        vec3 spray = beads(g*127.0,dropAge*1.3,31.0+cycle,footprint*127.0,0.0);
        vec2 smallN = 0.86*fine.xy + 0.32*spray.xy;
        float mist = clamp(fine.z + 0.35*spray.z,0.0,1.0)*uRain;
        vec4 dr = texture(tDrops,vUv);
        vec2 bn = dr.rg*2.0-1.0;
        float big = dr.a;
        vec2 lens = -bn*(0.013 + 0.023*dr.b);
        vec2 refraction = -smallN*0.009*uRain + normal*track*(film*0.003 + ridge*0.009);
        refraction += vec2(-normal.y,normal.x)*pile*0.004 + vec2(g.x,1.0)*streak*0.007;
        vec2 uv = suv + mix(refraction,lens,big)*aspect;
        vec3 col = texture(tOutside,uv).rgb;
        float haze = (1.0-swept)*uRain;
        float blur = clamp(0.34*haze + 0.18*mist + 0.14*film + 0.29*big,0.0,0.65);
        if (blur > 0.04) {
          vec2 d = (1.0+2.3*haze+1.2*big)/uRes;
          vec2 a = d*vec2(0.91,0.37), b = d*vec2(-0.37,0.91);
          col = mix(col, (texture(tOutside,uv+a).rgb + texture(tOutside,uv-a).rgb
                         +texture(tOutside,uv+b).rgb + texture(tOutside,uv-b).rgb)*0.25, blur);
        }

        // Dark meniscus, soft sky reflected in the crown and a lower caustic.
        vec3 sky = uSkyTop*(0.34+0.56*uOpen);
        float rad = length(bn);
        float rim = smoothstep(0.54,0.96,rad);
        float cap = smoothstep(0.24,0.7,bn.y)*(1.0-smoothstep(0.65,0.99,rad));
        float caustic = smoothstep(0.33,0.81,-bn.y)*(1.0-smoothstep(0.76,1.0,rad));
        float sparkle = 1.0-smoothstep(0.035,0.23,length(bn-vec2(-0.27,0.46)));
        col *= 1.0 - big*(0.12 + 0.46*rim) - (1.0-big)*mist*0.25;
        col += sky*big*(0.014 + 0.126*cap + 0.057*caustic + 0.31*sparkle);
        col += sky*(1.0-big)*(0.115*max(0.0,smallN.y)*uRain + 0.009*mist);
        col += sky*(0.128*pile + 0.016*ridge + 0.008*film*(0.7+track));
        col *= vec3(0.954,0.971,0.97)*(1.0-0.06*haze);
        col += sky*(0.002*haze+streak*0.008);

        // Dot-matrix ceramic frit tapering out from the black bonded border.
        float border = min(${f(G.W*0.5)}-abs(g.x),min(${f(G.H)}-g.y,g.y));
        float dots = length(fract(g*178.0)-0.5);
        float dotAA = min(0.45,footprint*82.0);
        float mask = 1.0-smoothstep(0.008,0.012,border);
        float dotR = 0.43*(1.0-smoothstep(0.010,0.026,border));
        mask = max(mask,(1.0-smoothstep(dotR-dotAA,dotR+dotAA,dots))*smoothstep(0.01,0.18,dotR));
        col = mix(col,vec3(0.002,0.003,0.003),mask*0.92);
        // Glass beads are attached to the car, so suppress the world speed
        // blur locally. Alpha is the velocity mask consumed by the post pass.
        gl_FragColor = vec4(col,1.0-max(0.65*big,0.44*mist));
      }`,
  });
}

export function sideGlassMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...U, tOutside: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uSpeed: { value: 0 } },
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`,
    fragmentShader: COMMON + BEADS + /* glsl */`
      uniform sampler2D tOutside; uniform vec2 uRes; uniform float uSpeed; varying vec2 vUv;
      void main(){
        vec2 suv = gl_FragCoord.xy/uRes, aspect = vec2(uRes.y/uRes.x,1.0);
        vec2 g = vUv*vec2(1.45,0.42);
        float footprint = max(length(dFdx(g)),length(dFdy(g)));
        vec3 b = beads(g*53.0,8.0,5.0,footprint*53.0,0.8*smoothstep(5.0,27.0,uSpeed));
        vec3 f = beads(g*113.0,8.0,19.0,footprint*113.0,0.0);
        vec2 off = (b.xy*0.015+f.xy*0.005)*aspect;
        vec3 col = texture(tOutside,suv-off).rgb;
        col *= vec3(0.82,0.87,0.86)*(1.0 - 0.28*b.z - 0.11*f.z);
        col += uSkyTop*(0.004+0.080*max(0.0,b.y)+0.032*max(0.0,f.y));
        gl_FragColor = vec4(col,1.0-max(0.55*b.z,0.25*f.z));
      }`,
  });
}

export function dropMaterial() {
  return new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec4 iDrop;
      attribute vec2 iFlow;
      varying vec2 vQ, vDir;
      varying float vDrag;
      void main(){
        vDrag = length(iFlow);
        vDir = vDrag > 0.001 ? iFlow / vDrag : vec2(0.0,1.0);
        vQ = vec2(position.x,position.y - (1.0-position.y)*vDrag*0.5);
        vec2 p = iDrop.xy + mat2(vDir.y,-vDir.x,vDir.x,vDir.y)*vQ*iDrop.zw;
        gl_Position = projectionMatrix*viewMatrix*vec4(p,0.0,1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vQ, vDir;
      varying float vDrag;
      void main(){
        // The meniscus is round at rest. Motion pulls a narrow, wavering tail
        // behind the bulb; the lens normal follows the same distorted contour.
        float tail = smoothstep(0.0,1.4,-vQ.y)*min(1.0,vDrag);
        vec2 q = vec2(vQ.x,vQ.y/(1.0+step(vQ.y,0.0)*vDrag));
        q.x = q.x*(1.03+tail*1.8) + 0.28*tail*sin(vQ.y*4.4);
        float r2 = dot(q,q);
        if (r2 >= 1.0) discard;
        vec2 n = mat2(vDir.y,-vDir.x,vDir.x,vDir.y)*q;
        gl_FragColor = vec4(n*0.5+0.5,sqrt(1.0-r2),(1.0-smoothstep(0.61,1.0,r2))*(1.0-0.52*tail));
      }`,
  });
}

const FSV = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export function blitMaterial() {
  return new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: FSV,
    fragmentShader: /* glsl */`uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture(t, vUv).rgb, 1.0); }` });
}

// ---------- 4. folded filmic "overcast print" post ----------
export function postMaterial(contacts) {
  return new THREE.ShaderMaterial({
    defines: contacts ? { CABIN_CONTACTS: 1 } : {},
    depthTest: false, depthWrite: false,
    uniforms: { uPalm: {value:new THREE.Vector3()}, uTravel: {value:new THREE.Vector2()},
      tDepth: { value: null }, uDepth: { value: new THREE.Vector3() }, tScene: { value: null }, uBlur: { value: 0 }, uFocus: { value: new THREE.Vector2(0.5, 0.58) }, uExposure: { value: 1.0 }, uTime: { value: 0 }, uAspect: { value: 1 }, uBoost: { value: 0 }, uFade: { value: 0 } },
    vertexShader: FSV,
    fragmentShader: /* glsl */`
      uniform sampler2D tScene; uniform float uBlur, uExposure, uTime, uAspect, uBoost, uFade; uniform vec2 uFocus; varying vec2 vUv;
      float h(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
      vec3 curve(vec3 x){
        x = max(vec3(0.0), x);
        return clamp(x*(2.02*x + 0.22)/(x*(2.08*x + 0.65) + 0.123), 0.0, 1.0);
      }
      vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
      #ifdef CABIN_CONTACTS
        uniform sampler2D tDepth;
        uniform vec3 uPalm;
        uniform vec2 uTravel;
        uniform vec3 uDepth; // near, far, cot(half vertical FOV)
        float depthAt(vec2 uv){
          float z = texture(tDepth,uv).r;
          return uDepth.x*uDepth.y/mix(uDepth.y,uDepth.x,z);
        }
        // Paired horizon angles cancel on an inclined plane. Neighbours more
        // than a few centimetres away cannot darken an unrelated silhouette.
        float horizon(float dz, float r){
          return dz*inversesqrt(r*r+dz*dz)*(1.0-smoothstep(0.017,0.064,abs(dz)));
        }
        float contact(vec2 uv, float z){
          vec2 px = 1.0/vec2(textureSize(tDepth,0));
          float metric = 2.0*z*px.y/uDepth.z;
          float sum = 0.;
          vec2 dir = vec2(0.944,0.330);
          for (int i=0; i<8; i++){
            float f = (float(i)+1.0)*0.125;
            vec2 stride = round(dir*(1.25+min(42.0,0.024/metric)*f*f));
            float r = length(stride)*metric;
            float a = horizon(z-depthAt(uv+stride*px),r);
            float b = horizon(z-depthAt(uv-stride*px),r);
            sum += max(0.0,a+b-0.085);
            dir = mat2(0.3624,0.9320,-0.9320,0.3624)*dir;
          }
          return max(0.42,1.0-0.115*sum);
        }
      #endif
      void main(){
        vec4 s = texture(tScene, vUv);
        vec3 c = s.rgb;
        #ifdef CABIN_CONTACTS
          if (s.a<0.1) {
            float z = depthAt(vUv);
            // Keep the road and displays sharp. Limit the shutter to the
            // hand and cuff in eye space, tapering away towards the elbow.
            if (dot(uTravel,uTravel)>1e-7) {
              vec2 xy = (vUv*2.-1.)*vec2(uAspect,1.)*z/uDepth.z;
              float weight = 1.-smoothstep(0.074,0.193,distance(vec3(xy,-z),uPalm));
              if (weight>0.) {
                for (int i=1;i<=3;i++){
                  vec2 d = uTravel*weight*float(i)/6.;
                  c += texture(tScene,vUv+d).rgb + texture(tScene,vUv-d).rgb;
                }
                c /= 7.;
              }
            }
            c *= contact(vUv,z);
          }
        #endif
        // speed blur on the world only (cabin pixels carry alpha 0)
        vec2 dir = vUv - uFocus;
        float amt = uBlur*smoothstep(0.1, 0.6, length(dir*vec2(uAspect, 1.0)))*s.a;
        if (amt > 0.002){
          float ws = 1.0;
          for (int i = 1; i < 8; i++){
            float t = float(i)/7.0; vec4 q = texture(tScene, vUv - dir*amt*t*0.043);
            float w = q.a*(1.0 - t*0.6); c += q.rgb*w; ws += w;
          }
          c /= ws;
        }
        if (!(c.r + c.g + c.b < 1e5)) c = vec3(0.0);
        // Soft toe preserves separation in the cabin. One display transform after HDR resolve.
        c = curve(c*uExposure);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, 0.87);
        c *= mix(vec3(0.967, 1.0, 1.035), vec3(1.005, 1.0, 0.975), smoothstep(0.03, 0.5, l));
        c = mix(c, c*c*(3.0 - 2.0*c), 0.08) + vec3(0.0009,0.0012,0.0011);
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
