// The stage lies inside a valley. Three irregular ridges share its world
// coordinates so a pass stays put when seen through a bend or in the mirror.
import * as THREE from 'three';
import { vnoise, smoothstep } from './stage.js';
import { COMMON, U } from './shaders.js';

const TAU = 2 * Math.PI;
const ranges = [
  // distance from the valley centre, radial samples, base elevation and relief in metres
  { radius: 710, rows: 7, base: 4, relief: 47, trees: 10 },
  { radius: 1510, rows: 11, base: 47, relief: 179, trees: 6 },
  { radius: 3060, rows: 14, base: 245, relief: 439, trees: 0 },
];

// Sample in the horizontal plane (including the last/first column). Eroded
// spurs run down from an irregular crest, with smaller gullies between them.
function ridgePoint(range, angle, t) {
  const { radius, base, relief } = range;
  const dx = Math.cos(angle), dz = Math.sin(angle);
  const x = dx + radius * 0.013, z = dz;
  const r = radius * (0.64 + t * (0.28 + 0.16 * vnoise(x*4, z*4)));
  const u = x + (1-t) * (0.19*dx + 0.23*(vnoise(x*5,z*6)-0.5));
  const v = z + (1-t) * (0.19*dz + 0.23*(vnoise(x*6,z*5+7)-0.5));
  let h = 0.63*vnoise(u*4,v*4) + 0.26*vnoise(u*11,v*11);
  for (let f = 9, w = 0.21; f < 600; f *= 2.1, w *= 0.62) {
    const n = vnoise((u+0.08)*f, (v-0.06)*f);
    h += w * (0.37 - Math.abs(2*n-1));
  }
  const y = (base + relief * (0.12 + h)) * t - radius * 0.045 * (1-t);
  return [110 + dx*r, y, 240 + dz*r];
}

// Share the same four spruce silhouettes between the roadside tree cores and
// the forest on the hills. Alpha stores coverage, grey stores light on twigs.
export function spruceAtlas(random) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 768;
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < 4; i++) {
    const x = 128 + i*256;
    const spread = 0.66 + i*0.13;
    ctx.fillStyle = '#424242';
    ctx.fillRect(x-1, 2, 2, 741);
    for (let y = 687; y > 8; y -= 3 + random()*8) {
      const span = 120 * Math.pow(y/687, spread);
      for (const side of [-1,1]) {
        const w = span * side * (0.43 + random()*0.54);
        const drop = (0.02 + random()*0.37)*span;
        const light = 0.4 + 0.6*random();
        for (let j = 0; j < 22; j++) {
          const t = j/22, u = x + t*w, v = y + drop*t + 0.1*span*Math.sin(t*Math.PI);
          const tip = (0.12 + random()*0.23)*span*(1-0.8*t);
          const shade = Math.floor(light*(80 + 87*random() + 88*t));
          ctx.strokeStyle = 'rgb('+shade+','+shade+','+shade+')';
          ctx.lineWidth = 2 + 0.033*span*(1-t);
          ctx.beginPath();
          ctx.moveTo(u, v - random()*7);
          ctx.lineTo(u+w*0.09, v+1);
          ctx.lineTo(u+w*0.11, v+tip);
          ctx.stroke();
        }
      }
    }
  }
  return new THREE.CanvasTexture(canvas);
}

const terrainVertex = /* glsl */`
  varying vec3 vP, vN;
  void main(){
    vP = position; vN = normal;
    gl_Position = projectionMatrix * viewMatrix * vec4(position,1.);
  }`;

// Air colour depends on the kilometres of valley between the eye and a
// slope. Keep the shaded flank distinct from the lighter one behind it.
const valley = COMMON + /* glsl */`
  vec3 distant(vec3 p, vec3 albedo){
    float d = distance(cameraPosition, p);
    float haze = 1.0-exp(-0.00030*d);
    vec3 air = mix(vec3(0.17,0.225,0.27), vec3(0.29,0.36,0.445), smoothstep(650.,3400.,d));
    return mix(albedo, air, haze);
  }`;

const terrainFragment = valley + /* glsl */`
  varying vec3 vP, vN;
  void main(){
    vec3 N = normalize(vN);
    vec2 p = vP.xz + vP.y*vec2(-0.22,0.33);
    float grain = fbm(p*0.059);
    float breaks = fbm(p*0.012+0.74*grain);
    float light = max(0.,dot(N,normalize(uSunDir*vec3(1.,0.56,1.))));
    float rock = smoothstep(0.39,0.89, 1.-N.y + vP.y*0.00135 + 0.92*(breaks-0.5));
    vec3 fir = vec3(0.016,0.035,0.027)*(0.24+1.19*breaks+0.58*grain);
    vec3 stone = vec3(0.15,0.16,0.17)*max(0.15,2.4*grain+1.28*breaks-0.81);
    vec3 c = mix(fir,stone,rock)*(0.24+1.41*light*light);
    gl_FragColor = vec4(distant(vP,c),1.);
  }`;

function treeline(roots, crowns) {
  const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
  geo.instanceCount = roots.length / 4;
  geo.setAttribute('root', new THREE.InstancedBufferAttribute(new Float32Array(roots), 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, crowns: { value: crowns } },
    side: THREE.DoubleSide, alphaToCoverage: true,
    vertexShader: /* glsl */`
      attribute vec4 root;
      varying vec3 vP; varying vec2 vUv; varying float vShade;
      void main(){
        vec2 dir = normalize(cameraPosition.xz-root.xz);
        vec3 right = vec3(dir.y,0.,-dir.x);
        vP = root.xyz + root.w*(right*position.x*0.56 + vec3(0.,uv.y,0.));
        vUv = vec2((float(gl_InstanceID%4)+uv.x)*0.25,uv.y);
        vShade = (0.66+0.33*fract(root.w*3.67))*(0.41+0.64*uv.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.);
      }`,
    fragmentShader: valley + /* glsl */`
      uniform sampler2D crowns;
      varying vec3 vP; varying vec2 vUv; varying float vShade;
      void main(){
        vec4 t = texture(crowns,vUv);
        if(t.a < 0.31) discard;
        vec3 c = vec3(0.027,0.06,0.045)*vShade*(0.27+t.r*1.4);
        gl_FragColor = vec4(distant(vP,c), smoothstep(0.31,0.68,t.a));
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

export function buildLandscape(scene, random, crowns, tier) {
  const positions = [], indices = [], roots = [];
  const columns = tier.name === 'high' ? 1536 : tier.name === 'mid' ? 1024 : 768;
  for (const range of ranges) {
    const { rows } = range;
    for (let row = 0; row <= rows; row++) {
      for (let i = 0; i < columns; i++) {
        const a = TAU*i/columns;
        const j = positions.length / 3, k = i+1 === columns ? j+1-columns : j+1;
        positions.push(...ridgePoint(range, a, row/rows));
        if (row) indices.push(j-columns,k-columns,j, j,k-columns,k);
      }
    }
    if (!range.trees) continue;
    // Root each copse on the actual terrain triangles. Jitter the radial
    // spacing too, so the trees don't trace the rows of the mesh.
    const start = positions.length/3 - columns*(rows+1);
    const p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3();
    // Fixed angular samples keep the same groves at every detail level.
    for (let i = 0; i < 1536; i++) {
      for (let j = 0; j < range.trees; j++) {
        const row = rows - 0.001 - (j < 2 ? random()*0.36 : random()*(rows-1));
        const col = (i+random())*columns/1536, size = 9+random()*16;
        if (j >= 2 && j >= range.trees*columns/1536) continue;
        const k = start + Math.floor(row)*columns + Math.floor(col);
        const next = col < columns-1 ? k+1 : k+1-columns;
        const x = col%1, y = row%1, top = x+y > 1;
        p.fromArray(positions,3*(top ? next+columns : k)).multiplyScalar(Math.abs(1-x-y));
        q.fromArray(positions,3*next); r.fromArray(positions,3*(k+columns));
        p.addScaledVector(q,top ? 1-y : x).addScaledVector(r,top ? 1-x : y);
        const grove = smoothstep(0.16,0.78,vnoise(p.x/46,p.z/46));
        const h = size*(0.46+0.77*grove)*(1-smoothstep(130,239,p.y));
        if (h > 4) roots.push(p.x,p.y-0.12*h,p.z,h);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: terrainVertex, fragmentShader: terrainFragment });
  const hills = new THREE.Mesh(geo, mat);
  hills.renderOrder = 1;
  const woods = treeline(roots, crowns);
  woods.renderOrder = 2;
  scene.add(hills, woods);
}
