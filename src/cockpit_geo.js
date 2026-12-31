// OVERCAST — procedural modelling kit for the cockpit: variable-section sweeps (tubes, fingers,
// sleeves, straps), rounded boxes, lathes, and the canvas-printed textures (pace notes, helmet livery).
import * as THREE from 'three';

const _v = new THREE.Vector3(), _t = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3();
const CAP = 5; // rings on each rounded end of a sweep
export const V3 = (a) => (a.isVector3 ? a : new THREE.Vector3(a[0], a[1], a[2]));

// Sweep a cross-section along a centripetal Catmull-Rom path with parallel-transported frames.
// r: number | [rx, ry] | (t, ang) => number | [rx, ry].  rx runs along the frame normal (seeded by `up`).
export function sweep(pts, o = {}) {
  const seg = o.seg ?? 32, rad = o.rad ?? 14, closed = !!o.closed;
  const curve = pts instanceof THREE.Curve ? pts : new THREE.CatmullRomCurve3(pts.map(V3), closed, 'centripetal');
  const len = curve.getLength();
  const T = [], N = [], B = [];
  for (let i = 0; i <= seg; i++) T.push(curve.getTangentAt(Math.min(1, i / seg)).clone());
  const up = o.up ? V3(o.up).clone() : (Math.abs(T[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0));
  let n0 = up.sub(_t.copy(T[0]).multiplyScalar(up.dot(T[0]))).normalize();
  for (let i = 0; i <= seg; i++) {
    if (i > 0) { n0 = N[i - 1].clone().sub(_t.copy(T[i]).multiplyScalar(N[i - 1].dot(T[i]))).normalize(); }
    N.push(n0.clone()); B.push(new THREE.Vector3().crossVectors(T[i], n0).normalize());
  }
  const R = (t, a) => { const r = typeof o.r === 'function' ? o.r(t, a) : (o.r ?? 0.02); return Array.isArray(r) ? r : [r, r]; };
  const pos = [], nrm = [], uv = [], idx = [];
  const rings = [];
  const ring = (P, Ni, Bi, Ti, t, scale, push) => {
    const base = pos.length / 3;
    for (let j = 0; j <= rad; j++) {
      const a = (j / rad) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const [rx, ry] = R(t, a);
      _v.copy(P).addScaledVector(Ni, c * rx * scale).addScaledVector(Bi, s * ry * scale).addScaledVector(Ti, push);
      pos.push(_v.x, _v.y, _v.z);
      _n.copy(Ni).multiplyScalar(c * ry).addScaledVector(Bi, s * rx).normalize();
      if (scale < 0.999) _n.multiplyScalar(scale).addScaledVector(Ti, Math.sign(push) * Math.sqrt(Math.max(0, 1 - scale * scale))).normalize();
      nrm.push(_n.x, _n.y, _n.z);
      uv.push((j / rad) * (o.uRep ?? 1), (t * len + push) * (o.vRep ?? 10));
    }
    rings.push(base);
  };
  if (o.roundStart) for (let k = CAP; k >= 1; k--) { const ph = (k / CAP) * Math.PI / 2; const r0 = R(0, 0)[0]; ring(curve.getPointAt(0), N[0], B[0], T[0], 0, Math.cos(ph), -Math.sin(ph) * r0 * (o.capK ?? 1)); }
  for (let i = 0; i <= seg; i++) ring(curve.getPointAt(Math.min(1, i / seg)), N[i], B[i], T[i], i / seg, 1, 0);
  if (o.roundEnd) for (let k = 1; k <= CAP; k++) { const ph = (k / CAP) * Math.PI / 2; const r1 = R(1, 0)[0]; ring(curve.getPointAt(1), N[seg], B[seg], T[seg], 1, Math.max(0.02, Math.cos(ph)), Math.sin(ph) * r1 * (o.capK ?? 1)); }
  for (let q = 0; q < rings.length - 1; q++) {
    const a0 = rings[q], a1 = rings[q + 1];
    // B = T × N, so B × T points outwards. Keep winding consistent with
    // the vertex normals so two-sided shading lights the outside of the tube.
    for (let j = 0; j < rad; j++) idx.push(a0 + j, a0 + j + 1, a1 + j, a0 + j + 1, a1 + j + 1, a1 + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  if (o.smooth) g.computeVertexNormals();
  return g;
}

// Sample the roundover independently of the flat face dimensions. The centre
// cell spans the entire flat portion, even for a very thin panel.
export function roundedBox(w, h, d, r, s = 4) {
  r = Math.min(r, w / 2, h / 2, d / 2);
  const count = s * 2 + 1;
  const g = new THREE.BoxGeometry(count, count, count, count, count, count);
  const { position: p, normal: n, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const sx = Math.sign(p.getX(i)), sy = Math.sign(p.getY(i)), sz = Math.sign(p.getZ(i));
    _v.set(p.getX(i) - 0.5 * sx, p.getY(i) - 0.5 * sy, p.getZ(i) - 0.5 * sz).normalize();
    const x = sx * (w / 2 - r) + r * _v.x, y = sy * (h / 2 - r) + r * _v.y, z = sz * (d / 2 - r) + r * _v.z;
    const u = n.getX(i) ? -n.getX(i) * z / d : (n.getZ(i) || 1) * x / w;
    const v = n.getY(i) ? -n.getY(i) * z / d : y / h;
    uv.setXY(i, u + 0.5, v + 0.5);
    p.setXYZ(i, x, y, z); n.setXYZ(i, _v.x, _v.y, _v.z);
  }
  return g;
}

// Lathe from [radius, y] pairs (smooth normals).
export function lathe(profile, seg = 32) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), seg);
  g.computeVertexNormals(); return g;
}

// Ellipsoid blob deformed by a function (for palms, knuckle pads, helmet shells).
export function blob(rx, ry, rz, ws = 24, hs = 16, deform) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.set(p.getX(i), p.getY(i), p.getZ(i));
    if (deform) deform(_v);
    p.setXYZ(i, _v.x * rx, _v.y * ry, _v.z * rz);
  }
  g.computeVertexNormals(); return g;
}

export function mesh(g, m, parent, pos, rot, scl) {
  const x = new THREE.Mesh(g, m);
  if (pos) x.position.set(pos[0], pos[1], pos[2]);
  if (rot) x.rotation.set(rot[0], rot[1], rot[2], rot[3] || 'XYZ');
  if (scl) x.scale.set(scl[0], scl[1], scl[2]);
  if (parent) parent.add(x);
  return x;
}

// Combine rigid, opaque details in the pivot's local frame. Keep every
// animated component (including changing emissive lamps) on its own pivot
// or material. Only for static child meshes with position, normal and UVs.
export function batchRigid(group) {
  const batches = new Map();
  group.updateWorldMatrix(true, true);
  const inverse = group.matrixWorld.clone().invert();
  group.traverse(m => {
    if (!m.isMesh) return;
    if (!batches.has(m.material)) batches.set(m.material, []);
    batches.get(m.material).push(m);
  });
  const matrix = new THREE.Matrix4(), normal = new THREE.Matrix3();
  group.clear();
  for (const [material, parts] of batches) {
    const size = parts.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
    const pos = new Float32Array(size * 3), nrm = new Float32Array(size * 3), uv = new Float32Array(size * 2);
    const indices = [];
    let offset = 0;
    for (const m of parts) {
      const g = m.geometry, a = g.attributes;
      matrix.multiplyMatrices(inverse, m.matrixWorld);
      normal.getNormalMatrix(matrix);
      for (let j = 0; j < a.position.count; j++) {
        _v.fromBufferAttribute(a.position, j).applyMatrix4(matrix).toArray(pos, (j + offset) * 3);
        _n.fromBufferAttribute(a.normal, j).applyNormalMatrix(normal).toArray(nrm, (j + offset) * 3);
      }
      uv.set(a.uv.array, offset * 2);
      const count = g.index ? g.index.count : a.position.count;
      for (let j = 0; j < count; j++) indices.push(offset + (g.index ? g.index.getX(j) : j));
      offset += a.position.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(indices);
    mesh(g, material, group);
  }
  return group;
}

// Both crew members wear the same continuous glove. All sections are
// modelled in millimetres on a right-hand grip, then mirrored at the pivot.
// +X points out from the held object, +Y follows its edge, +Z faces the wearer.
const wrist = new THREE.Vector3(0.019, -0.052, 0.080);
const forearm = new THREE.Vector3(0, -0.78, 0.626).normalize();
const range = n => Array.from({length: n}, (_, i) => i);

// One Catmull-Clark pass at construction. Shared edges across the web,
// fingertips and material boundaries give continuous positions and normals.
function finishGlove(points, faces, seams, materials, notes) {
  const group = new THREE.Group(), edges = new Map();
  const rest = points.slice(), n = points.length;
  const edgeID = (a,b) => Math.min(a,b) * n + Math.max(a,b);
  const sums = points.map(() => new THREE.Vector3()), count = new Uint8Array(n);
  for (const f of faces) {
    const c = new THREE.Vector3();
    for (const i of f.ids) c.add(points[i]);
    f.center = points.push(c.divideScalar(f.ids.length)) - 1;
    f.edges = f.ids.map((a,i,ids) => {
      const b = ids[(i+1) % ids.length], id = edgeID(a,b);
      if (!edges.has(id)) edges.set(id, points.push(points[a].clone().add(points[b]).multiplyScalar(0.25)) - 1);
      const j = edges.get(id);
      points[j].addScaledVector(c,0.25);
      sums[a].add(c).add(points[a]).add(points[b]);
      count[a]++;
      return j;
    });
  }
  rest.forEach((p,i) => {
    const k = count[i];
    points[i] = p.multiplyScalar(1 - 3/k).addScaledVector(sums[i], 1/(k*k));
  });
  // The knit compresses around the wrist and pulls diagonally into the
  // thumb. Displace the actual subdivided surface and the binding together.
  for (const p of points) {
    const dorsal = THREE.MathUtils.smoothstep(p.x,0.012,0.031)
      * (1 - THREE.MathUtils.smoothstep(Math.abs(p.z-0.032),0.007,0.032));
    const crease = 0.0017*dorsal*Math.sin(285*p.z + 83*p.y + 1.1*Math.sin(194*p.y));
    p.x += crease;
    p.y += crease*THREE.MathUtils.smoothstep(p.y,0.012,0.036);
    // Flatten the opposing pads against both faces of the notebook.
    if (notes && p.x < -0.004) p.z = p.z > 0 ? Math.max(p.z,0.0063) : Math.min(p.z,-0.010);
    const d = _v.copy(p).sub(wrist).dot(forearm);
    if (d < -0.039 || d > 0.075) continue;
    _v.addScaledVector(forearm,-d);
    const a = Math.atan2(_v.y,_v.x);
    const pinch = Math.sin(236*d + 1.3*Math.sin(2*a+59*d)) + 0.45*Math.sin(435*d+3*a);
    const weight = 1 - THREE.MathUtils.smoothstep(Math.abs(d-0.018),0.015,0.057);
    p.addScaledVector(_v.normalize(),weight*(0.0016*pinch - 0.0011*Math.max(0,-pinch)**2));
  }
  const indices = materials.map(() => []);
  for (const {ids, edges, center, mat} of faces) ids.forEach((a,i) => {
    const b = edges[i], d = edges[(i + ids.length - 1) % ids.length];
    indices[mat].push(a,b,center, a,center,d);
  });
  const surface = new THREE.BufferGeometry().setFromPoints(points);
  const uv = points.flatMap(p => [(p.x + 0.48*p.z)*7, (p.y - 0.7*p.z)*7]);
  surface.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  // Project the silkscreen once in the flat of the knuckles. It must stay
  // on the same leather through both the thumb movement and the wrist bend.
  surface.setAttribute('inkUV',new THREE.Float32BufferAttribute(points.flatMap(p => notes
    ? [0.5 + (p.z*0.82-p.x*0.64-0.019)/0.081,
       0.54 + (p.y*0.94+p.x*0.24+p.z*0.24-0.015+Math.max(0,0.031-p.x)*2)/0.068]
    : [(p.x+0.022)/0.08, 1-(p.z*0.68-p.y*0.73+0.007)/0.08]),2));
  surface.setIndex(indices.flat());
  let offset = 0;
  indices.forEach((idx,i) => {
    surface.addGroup(offset, idx.length, i);
    offset += idx.length;
  });
  surface.computeVertexNormals();
  mesh(surface,materials,group);
  // Binding follows the subdivided edge loops, including the inside of
  // the thumb saddle. It shares the skin weights of the leather beneath.
  const piping = new THREE.Group();
  for (const [path, radius] of seams) {
    const line = [points[path[0]]];
    for (let i=1; i<path.length; i++) {
      line.push(points[edges.get(edgeID(path[i-1],path[i]))],points[path[i]]);
    }
    mesh(sweep(line,{seg:line.length, rad:5, r:radius}),materials[3],piping);
  }
  group.add(batchRigid(piping));
  return group;
}

// Subdivide the two poses with identical topology, including the bindings.
// Uncurl the fingers by lengthening their bend radius at constant arc length.
function gripPose(M, pose, side = 0) {
  const open = pose === 'release', notes = pose === 'notes';
  const points = [], faces = [], seams = [];
  const point = (x,y,z) => points.push(new THREE.Vector3(x,y,z).multiplyScalar(0.001)) - 1;
  const bridge = (a,b,material) => a.forEach((p,j) => {
    const k = (j+1) % a.length, mat = material(j);
    if (mat >= 0) faces.push({ids:[p,a[k],b[k],b[j]],mat});
  });
  const close = (ids,mat) => faces.push({ids,mat});
  // Centre, thickness, transverse half-width and cant of the palm.
  // Broad knuckles fan out from the narrower, oblique carpal arch.
  const palm = [
    [31, 0, 6, 13, 43, 0], [30,-1,13,15,44,2], [26,-2,19,17,45,4],
    [23,-3,26,20,45,6], [21,-6,35,23,44,10], [19,-12,45,26,40,13],
    [17,-23,57,29,37,17], [18,-34,68,30,31,21], [19,-44,74,27,26,24],
    [19,-52,80,28,24,26],
  ].map(([x,y,z,r,w,c],i) => range(20).map(j => {
    if (i>2 && i<6 && j>6 && j<12) return null; // open thumb socket
    const a = j*Math.PI/10, t = Math.sin(a);
    const u = Math.cos(a), b = [0,0.25,0.50,0.75,0.95,1][5-Math.abs(j%10-5)]*Math.sign(t);
    const f = THREE.MathUtils.lerp(b,t,THREE.MathUtils.smoothstep(i,0,5));
    const arc = (w*f)**2/350 * Math.max(0,1-i/6);
    const tendon = Math.max(0,u)*Math.cos(Math.PI*(j+1))*Math.max(0,1-i/7);
    const knuckle = Math.max(0,t)**3*Math.max(0,1-i/8);
    return point(x+r*u-arc+tendon*3.45 + knuckle*(u*12-4), y+w*f, z+c*f+knuckle*2);
  }));
  for (let i=0;i<palm.length-1;i++) {
    bridge(palm[i],palm[i+1], j => {
      if (i>=2 && i<6 && j>=6 && j<12) return -1;
      const gripStart = i>=6 ? 9 : notes ? 7 : 6;
      if (j>=gripStart && j<14) return 1;
      if (i >= 1 && i <= 3 && (j < 3 || j >= 17)) return i === 2 ? 2 : 5;
      return j<4 && i>=4 ? 5 : 0;
    });
  }
  // The entire thumb grows out of the thenar opening in the palm. A wide
  // saddle narrows toward an opposed pad, flattened on the suede rim.
  const socket = [
    ...palm[2].slice(6,13), palm[3][12],palm[4][12],palm[5][12],
    ...palm[6].slice(6,13).reverse(), palm[5][6],palm[4][6],palm[3][6],
  ];
  const thumb = [socket];
  // On the book the thumb crosses the margin, with its pad parallel to
  // the top sheet (+6.3 mm). The rim grip curls farther under the wheel.
  const sections = notes ? [
    [5,6,42,31,19,0.18,-6], [0,13,39,24,17,0.4,-5],
    [-4,19,34,19,16,0.66,-3], [-7,23,28,16,14,0.76,-2],
    [-11,26,24,14,13,0.61,-1], [-16,28,22,14,13,0.34,-1],
    [-22,29,18,13,12,0.18,0], [-27,28,16,12,11,0,0],
    [-32,27,16,10,10,-0.08,0], [-35,26,17,6,6,-0.12,0],
  ] : [
    [3,3,40,33,20,0.16,-6], [-7,9,38,24,18,0.36,-4],
    [-14,13,34,18,16,0.51,-2], [-19,15,29,15,14,0.74,-1],
    [-24,16,21,15,14,1.02,0], [-27,14,14,14,13,1.32,0],
    [-29,12,8,13,11,1.56,0], [-30,11,3,11,10,1.65,0], [-30,11,0,7,6,1.8,0],
  ];
  for (const [x,y,z,w,h,roll,skew] of sections) {
    const lift = side < 0 ? 12*THREE.MathUtils.smoothstep(-x,0,32) : 0;
    const twist = notes ? 0.48*THREE.MathUtils.smoothstep(-x,0,21) : 0;
    const loop = range(20).map(j => {
      const a = -(j+2)*Math.PI/10+twist, u = Math.cos(a), v = Math.sin(a);
      // Swing the thumb pad back around the saddle to clear the rim.
      const theta = open ? 1.04 * THREE.MathUtils.smoothstep(thumb.length, 1, 7) : 0;
      const rounded = notes && x === -27 ? 2.8*Math.cos((j-16)*Math.PI/6) : 0;
      const dx = x - rounded - Math.sin(roll)*h*v, dz = z + Math.cos(roll)*h*v - 40;
      return point(dx*Math.cos(theta)+dz*Math.sin(theta), y+w*u+skew*v+theta*4+lift,
        40+dz*Math.cos(theta)-dx*Math.sin(theta));
    });
    bridge(thumb.at(-1),loop,j => j<13 || (notes ? x<=-31 : j>=19) ? 1 : 0);
    thumb.push(loop);
  }
  close(thumb.at(-1),1);

  // Split the knuckles into four loops, sharing the web between digits.
  const base = palm[0], web = [base[5],point(31,22,5),point(32,1,5),point(31,-20,5),base[15]];
  for (let f=0; f<4; f++) {
    const j = 24-f*2, k = 6+f*2;
    let row = [base[j%20],base[(j-1)%20],base[(j-2)%20],web[f+1],base[k+2],base[k+1],base[k],web[f]];
    const tip = [2.17,2.40,2.21,1.90][f], width = [11.9,12,11.6,10.2][f];
    if (notes) {
      // Curl around the cover, then extend along its back (-10 mm).
      // Each finger has its own reach and lateral splay. The last three
      // rings roll from the flattened grip pad onto the fingertip.
      const reach = [35,44,38,24][f], y = [33,11,-10,-30][f];
      const bends = [[30,0,0.15,1],[27,-9,0.57,1],[20,-17,1.04,0.99],
        [10,-21,1.39,0.98],[0,-22,1.57,1],[-reach*0.38,-21,1.64,0.92],
        [-reach*0.73,f===3 ? -18 : -20,1.64,0.95],[-reach,f===3 ? -17.6 : -19,1.58,0.86],
        [-reach-4,-19,1.53,0.72],[-reach-7,-19,1.48,0.44]];
      for (const [x,z,a,r] of bends) {
        const loop = range(8).map(i => {
          const phase = (1-i)*Math.PI/4;
          const dy = y*(1+0.002*(30-x)) + Math.sin(phase)*width*r;
          const d = Math.cos(phase)*width*r;
          return point(x + d*Math.cos(a)-dy*dy/350, dy, z-d*Math.sin(a));
        });
        bridge(row,loop,i => (i>=3 && i<=(f ? 6 : 4)) || x < -reach*0.85 ? 1 : 0);
        row = loop;
      }
      close(row,1);
      continue;
    }
    for (const [a,rad,r] of [[-0.04,31,1],[-0.47,32,1],[-1.02,32,0.96],
      [-1.56,32,0.96],[-tip+0.31,30,0.93],[-tip,28,0.84],[-tip-0.15,27,0.55]]) {
      const loop = range(8).map(i => {
        const phase = (1-i)*Math.PI/4;
        const k = open ? [0.30,0.36,0.44,0.54][f] : 1;
        const y = [33,11,-10,-30][f]*(1+a*(open ? -0.044 : 0.036))+Math.sin(phase)*width*r;
        const d = rad/k+Math.cos(phase)*width*r;
        return point(rad+d*Math.cos(a*k)-rad/k-y*y/350,y,d*Math.sin(a*k));
      });
      bridge(row,loop,i=>a<-1.5 || (i>=3 && i<=6) ? 1 : 0);
      row=loop;
    }
    close(row,1);
  }

  // Flared cuff with gathered wrist, bound hem and a woven red pull tab.
  // The last ring turns back into the sleeve to hide the lining at full lock.
  const cuff = [palm.at(-1)];
  for (const [s,r,fold] of [[6,29,1.5],[12,30,1.8],[18,29,1.6],[26,33,2.8],[33,32,2.4],
    [42,32,1.5],[58,35,1.8],[71,38,1.2],[76,39,0.9],[81,39,0.6],[87,40,0.45],
    [104,43,0.4],[111,45,0.1],[115,45,0],[116,42,0],[113,36,0],[108,30,0]]) {
    const row = range(20).map(j => {
      const a = j*Math.PI/10;
      const pinch = fold*(Math.sin(2*a+s*0.32)+0.7*Math.sin(3*a-s*0.51));
      const height = s + 0.048*s*Math.sin(a-0.6) + fold*1.5*Math.cos(a+0.2*s);
      const width = r+pinch, y = (width+7*Math.exp(-s/50))*Math.sin(a);
      return point(19+width*Math.cos(a), -52+height*forearm.y+y*forearm.z, 80+height*forearm.z-y*forearm.y);
    });
    bridge(cuff.at(-1),row,j => {
      if (s>=115) return 2;
      if (s===111) return 3;
      if (s===81 || s===76 && j>=2 && j<7) return 4;
      if (s === 87 || s === 71 || (s===104 && (j<2 || j>=18))) return 2;
      if (j>=9 && j<12 || s === 18) return 1;
      if (s===12 || s===26) return 2;
      return j<4 ? 5 : 0;
    });
    cuff.push(row);
  }
  close(cuff.at(-1),2);
  const thenar = [...palm.slice(6),...cuff.slice(1,-4)].map(row=>row[9]).reverse();
  seams.push([[...palm.slice(5),...cuff.slice(1,6)].map(row=>row[4]),0.00054],
    [[...thenar,...thumb.slice(1,notes ? -2 : undefined).map(row=>row[13])],0.0007],
    [[...palm,...cuff.slice(1,7)].map(row=>row[17]),0.00061],
    [palm[3].slice(16).concat(palm[3].slice(0,5)),0.00066],
    [cuff[6].concat(cuff[6][0]),0.00057]);
  if (notes) seams.push([thumb.at(-3).slice(13),0.0006]);
  return finishGlove(points,faces,seams,[M.driverLeather,M.driverGrip,M.glovePad,M.stitch,M.suitRed,M.driverStretch],notes);
}

// The notebook grip is rigid relative to the page. Aim the gauntlet at
// its elbow only once, then keep the entire assembly on the book pivot.
export function noteGlove(M, side, elbow) {
  const glove = gripPose(M, 'notes', side);
  glove.scale.x = side;
  const direction = elbow.clone().multiply(glove.scale).sub(wrist).normalize();
  wristFlex(glove).aim(direction);
  // Lay the fabric grain over the finished wrist bend. Both faces of
  // the grip are seen from the driver's left, including the thumb pad.
  const {position,uv} = glove.children[0].geometry.attributes;
  for (let i=0; i<position.count; i++) {
    const x = position.getX(i)*side, y = position.getY(i), z = position.getZ(i);
    uv.setXY(i,(z*0.72+x*0.79)*7,(y+z*0.25-x*0.17)*7);
  }
  glove.userData.wrist = wrist.clone().multiply(glove.scale);
  return glove;
}

export function driverGlove(M, articulated = false) {
  const grip = gripPose(M, 'rim');
  if (articulated) {
    const free = gripPose(M, 'release');
    const poses = [];
    free.traverse(m => { if (m.isMesh) poses.push(m.geometry.attributes); });
    grip.traverse(m => {
      if (!m.isMesh) return;
      const {position, normal} = poses.shift();
      m.geometry.userData.free = {position, normal};
    });
  }
  return grip;
}

// Precompute the two weights per vertex once. The grip is rigid and the
// gauntlet follows the forearm, with a smooth bend through the carpal joint.
export function wristFlex(glove) {
  const parts = [], bend = new THREE.Quaternion();
  glove.traverse(m => {
    if (!m.isMesh) return;
    const {position,normal} = m.geometry.attributes;
    position.setUsage(THREE.DynamicDrawUsage); normal.setUsage(THREE.DynamicDrawUsage);
    const skin = [], fingers = [];
    const open = m.geometry.userData.free?.position;
    for (let i=0;i<position.count;i++) {
      const p = new THREE.Vector3().fromBufferAttribute(position,i);
      const weight = THREE.MathUtils.smoothstep(_v.copy(p).sub(wrist).dot(forearm),-0.034,0.040);
      // The piping crosses both regions. Keep the carpal end on the wrist
      // even if re-sampling the longer, open seam changed its vertex spacing.
      if (weight) skin.push({i,p:p.sub(wrist),n:new THREE.Vector3().fromBufferAttribute(normal,i),weight});
      else if (open && _v.fromBufferAttribute(open,i).distanceToSquared(p)>1e-16) {
        const lead = THREE.MathUtils.clamp(4*p.y,-0.13,0.13);
        fingers.push({i,p,n:new THREE.Vector3().fromBufferAttribute(normal,i),lead});
      }
    }
    parts.push({position,normal,skin,fingers,open,openN:m.geometry.userData.free?.normal});
  });
  const last = new THREE.Vector3();
  let previous = 0;
  return {wrist, aim(direction, release = 0) {
    if (last.distanceToSquared(direction)<1e-8 && previous === release) return;
    last.copy(direction);
    bend.setFromUnitVectors(forearm,direction);
    for (const {position,normal,skin,fingers,open,openN} of parts) {
      if (release !== previous) for (const {i,p,n,lead} of fingers) {
        const extend = release+lead*4*release*(1-release);
        _v.copy(p).lerp(_t.fromBufferAttribute(open,i),extend);
        _n.copy(n).lerp(_t.fromBufferAttribute(openN,i),extend).normalize();
        position.setXYZ(i,_v.x,_v.y,_v.z);
        normal.setXYZ(i,_n.x,_n.y,_n.z);
      }
      for (const {i,p,n,weight} of skin) {
        _v.copy(p).applyQuaternion(bend).lerp(p,1-weight).add(wrist);
        _n.copy(n).applyQuaternion(bend).lerp(n,1-weight).normalize();
        position.setXYZ(i,_v.x,_v.y,_v.z);
        normal.setXYZ(i,_n.x,_n.y,_n.z);
      }
      position.needsUpdate = normal.needsUpdate = true;
    }
    previous = release;
  }};
}

// The lining starts under the return of the gauntlet.
export function racingSleeve(M) {
  const sleeve = new THREE.Group();
  const arm = (t,a) => {
    const rib = Math.sin(t*31+Math.sin(a*2+t*9)*2.6);
    const r = 0.033+0.007*THREE.MathUtils.smoothstep(t,0,0.17)+0.015*t
      + Math.sin(a*3+t*11)*0.0027+rib*0.003;
    return [r,r*1.03];
  };
  mesh(sweep([[0,0.28,0],[0,1.04,0]],{seg:38,rad:24,up:[1,0,0],r:arm,smooth:true,vRep:2}),M.suit,sleeve);
  for (const a of [Math.PI/3,2*Math.PI/3]) {
    const pts = range(39).map(i => {
      const t=i/38, [rx,ry]=arm(t,a);
      return [(rx+0.0002)*Math.cos(a),0.28+0.76*t,-(ry+0.0002)*Math.sin(a)];
    });
    mesh(sweep(pts,{r:0.0012,seg:38,rad:6}),M.glovePad,sleeve);
  }
  return batchRigid(sleeve);
}

// Matching die-cut knuckle reinforcements and the two-peak team mark.
export function gloveInk() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.scale(6.4,6.4);
  const shape = (color,points) => {
    g.fillStyle = color; g.beginPath();
    for (const [x,y] of points) g.lineTo(x,y);
    g.closePath(); g.fill();
  };
  shape('#36393d',[[17,20],[29,14],[65,20],[61,24],[28,18]]);
  shape('#ae1720',[[22,23],[30,19],[61,25],[57,27],[30,22]]);
  g.translate(41,37);
  g.rotate(0.13);
  g.scale(0.81,0.81);
  shape('#242629',[[-18,6],[-6,-9],[-1,-3],[-4,1],[-6,-2],[-12,6]]);
  shape('#242629',[[-8,6],[5,-11],[18,6],[12,6],[5,-4],[-2,6]]);
  shape('#ba1719',[[1,6],[5,0],[9,6]]);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------- canvas textures ----------
function jitterText(g, txt, x, y, size, rot = 0) {
  let cx = x;
  for (const ch of txt) {
    g.save(); g.translate(cx, y + (Math.random() - 0.5) * size * 0.08); g.rotate(rot + (Math.random() - 0.5) * 0.08);
    g.fillText(ch, 0, 0); g.restore();
    cx += g.measureText(ch).width * (0.92 + Math.random() * 0.12);
  }
  return cx;
}
function scrawl(g, pts, w) { g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => { const jx = x + (Math.random() - 0.5) * 1.5, jy = y + (Math.random() - 0.5) * 1.5; i ? g.lineTo(jx, jy) : g.moveTo(jx, jy); }); g.stroke(); }
export const noteRings = range(15).map(i => (i-7)*0.014);
export function paceNoteTexture() {
  const c = document.createElement('canvas'); c.width = 768; c.height = 576; const g = c.getContext('2d');
  // warm off-white paper with fibres and a little damp cockling
  g.fillStyle = '#e9e4d6'; g.fillRect(0, 0, 768, 576);
  for (let i = 0; i < 2600; i++) { g.fillStyle = 'rgba(' + (120 + Math.random() * 60 | 0) + ',110,90,' + (Math.random() * 0.05).toFixed(3) + ')'; g.fillRect(Math.random() * 768, Math.random() * 576, 1 + Math.random() * 3, 1); }
  const grd = g.createRadialGradient(384, 300, 100, 384, 300, 520); grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(70,60,40,0.18)'); g.fillStyle = grd; g.fillRect(0, 0, 768, 576);
  g.strokeStyle = 'rgba(70,110,170,0.35)'; g.lineWidth = 1.5;
  for (let y = 120; y < 576; y += 56) { g.beginPath(); g.moveTo(0, y); g.lineTo(768, y); g.stroke(); }
  g.strokeStyle = 'rgba(200,60,60,0.45)'; g.beginPath(); g.moveTo(92, 60); g.lineTo(92, 576); g.stroke();
  // spiral punch holes
  for (const x of noteRings) {
    g.fillStyle = '#4a4640'; g.beginPath();
    g.ellipse(384+x*768/0.206, 26, 7, 9, 0, 0, 7); g.fill();
  }
  g.fillStyle = '#1b2a6b'; g.strokeStyle = '#1b2a6b'; g.textBaseline = 'alphabetic';
  g.font = 'bold 30px "Comic Sans MS", "Segoe Print", "Bradley Hand", cursive';
  jitterText(g, 'SS1  "PINE RIDGE"', 110, 92, 30);
  g.font = 'bold 44px "Comic Sans MS", "Segoe Print", "Bradley Hand", cursive';
  const lines = [['12', 'R4 / 60 / L3 CREST'], ['', '!! DONT CUT  > 100'], ['', 'L5+ TIGHTENS R2'], ['', 'OVER BRIDGE  KR'], ['', '150  R6 LONG / JUMP'], ['', 'MUD ON EXIT  CAUTION']];
  lines.forEach(([n, t], i) => {
    const y = 160 + i * 56; if (n) { g.fillStyle = '#9b1c1c'; jitterText(g, n, 22, y, 44); }
    // Leave a wider margin beside the heel of the left hand. Fit even
    // the longest warning when the browser substitutes a wider font.
    const start = i === 5 ? 178 : 130;
    g.save();
    g.translate(start,y);
    g.scale(Math.min(1,(757-start)/(g.measureText(t).width*1.04)),1);
    g.fillStyle = i === 1 || i === 5 ? '#9b1c1c' : '#1b2a6b';
    jitterText(g,t,0,0,44,-0.01);
    g.restore();
  });
  // hand-drawn corner symbols in the margin
  g.strokeStyle = '#1b2a6b'; g.lineCap = 'round';
  scrawl(g, [[40, 250], [40, 222], [52, 208], [70, 204]], 4); scrawl(g, [[62, 196], [72, 204], [62, 212]], 4);
  scrawl(g, [[60, 362], [60, 332], [46, 318], [26, 316]], 4); scrawl(g, [[36, 308], [24, 316], [36, 324]], 4);
  scrawl(g, [[24, 470], [70, 470]], 3); scrawl(g, [[30, 480], [64, 460]], 3);
  g.strokeStyle = '#9b1c1c'; scrawl(g, [[470, 176], [540, 178], [600, 172]], 3); scrawl(g, [[600, 236], [700, 240]], 3);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function helmetTexture() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; const g = c.getContext('2d');
  g.scale(2,2);
  g.fillStyle = '#eceef0'; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = '#b4161b'; g.fillRect(0, 257, 1024, 54);
  g.fillStyle = '#15191d'; g.fillRect(0, 247, 1024, 5); g.fillRect(0, 316, 1024, 4);
  // Match the two halves at the rear UV seam. The shell wraps clockwise
  // from the nape, so lettering reads right to left on the unwrapped map.
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const x of [0,1024]) {
    g.save();
    g.translate(x,0); g.scale(x ? -1 : 1,1);
    g.beginPath(); g.moveTo(0,102); g.bezierCurveTo(230,102,325,161,512,161);
    g.lineTo(512,194); g.bezierCurveTo(325,194,230,146,0,146); g.closePath();
    g.fillStyle = '#1d3f8f'; g.fill();
    g.restore();
    g.save();
    g.translate(x,284); g.scale(-1,1);
    g.fillStyle = '#fff'; g.font = 'italic 900 38px Arial, sans-serif';
    g.fillText('7',0,2);
    g.font = 'italic 900 26px Arial, sans-serif';
    g.fillText('OVERCAST',x ? 136 : -136,1,135);
    g.restore();
  }
  g.fillStyle = 'rgba(0,0,0,0.06)'; for (let i = 0; i < 4000; i++) g.fillRect(Math.random() * 1024, Math.random() * 512, 1, 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function labelTexture(items, w = 512, h = 128, fg = '#d8dade') {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = 'bold 15px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [t, x, y] of items) g.fillText(t, x, y);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
