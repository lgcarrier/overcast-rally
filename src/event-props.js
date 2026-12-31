// Start/finish arch, split markers and course tape. One shared print atlas and
// one static mesh per timing point, visible in the road and rear-view mirrors.
import * as THREE from 'three';
import { LEN, at, heightAt } from './stage.js';
import { propMaterial } from './shaders.js';
import { SECTORS } from './trial.js';

const spacing = LEN / SECTORS;
const tapeRun = (index) => index ? 12 : 42;
const ink = '#172027', cream = '#fff8df', orange = '#ff5729';
const header = [0,0,1024,112], tape = [0,824,1024,32], steel = [16,888,48,48];
const kit = (i) => [i*168,128,160,672];

function printAtlas() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  const fill = (color,x,y,w,h) => { g.fillStyle = color; g.fillRect(x,y,w,h); };
  const label = (text,x,y,size,color,width) => {
    g.font = 'italic 900 ' + size + 'px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color;
    g.fillText(text,x,y,width);
  };
  fill(ink,0,0,1024,1024);
  fill(orange,...header);
  fill(ink,222,0,580,112);
  label('FINISH',512,61,111,cream,430);
  for (const x of [42,842]) for (let i=0; i<5; i++) for (let j=0; j<4; j++)
    fill((i+j)%2 ? ink : cream,x+i*28,j*28,28,28);

  for (let i=0; i<=SECTORS; i++) {
    const [x,y,w,h] = kit(i);
    g.save(); g.translate(x,y);
    g.beginPath(); g.rect(0,0,w,h); g.clip();
    fill(i === 1 ? ink : orange,0,0,w,h);
    g.save(); g.transform(1,-0.31,0,1,0,0);
    const band = i === 1 ? orange : ink;
    fill(band,0,80,w,70); fill(band,0,161,w,16);
    fill(band,0,571,w,154); fill(band,0,544,w,16);
    if (i>1) fill(ink,0,0,w,324);
    g.restore();
    if (i<2) {
      g.translate(80,336); g.rotate(-Math.PI/2);
      label('OVERCAST',0,4,97,i ? cream : ink,321);
    } else {
      label('SPLIT',80,116,44,cream,132);
      label('0'+(i-1),80,213,137,orange,138);
      g.translate(80,409); g.rotate(-Math.PI/2);
      label('OVERCAST',0,4,65,ink,192);
    }
    g.restore();
    // Stitched seams and a light-catching edge on the printed sleeves.
    fill('#0003',x,y,6,h); fill('#fff3',x+6,y,2,h); fill('#0003',x+w-5,y,5,h);
  }
  fill(cream,...tape);
  g.save(); g.translate(0,824); g.transform(1,0,-0.7,1,0,0);
  for (let i=0; i<12; i++) fill(orange,i*96,0,53,32);
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Local frame is right, up, back, following the centreline. Keep all posts
// beyond automatic recovery (5.8 m). The prints follow the shoulder grade,
// with extra post length sunk into the uneven ditch beyond the gravel.
function frame(s,d,yaw = 0) {
  const p = at(s), y = heightAt(s,Math.sign(d)*5) + 0.02;
  const a = Math.atan2(-p.tx,-p.tz) + yaw, cs = Math.cos(a), sn = Math.sin(a);
  return (x,h,z = 0) => [p.x-p.tz*d+cs*x+sn*z, y+h, p.z+p.tx*d-sn*x+cs*z];
}

function station(s, index, mat) {
  const pos = [], uv = [], idx = [];
  function quad([x,y,w,h], a,b,c,d) {
    const n = pos.length/3;
    pos.push(...a,...b,...c,...d);
    for (const [u,v] of [[x,y+h],[x+w,y+h],[x+w,y],[x,y]])
      uv.push(u/1024,1-v/1024);
    idx.push(n,n+1,n+2, n,n+2,n+3);
  }
  function box(p,bottom,top,width,depth,face = steel) {
    const w = width/2, z = depth/2;
    const a = p(-w,bottom,z), b = p(w,bottom,z), c = p(w,top,z), d = p(-w,top,z);
    const e = p(-w,bottom,-z), f = p(w,bottom,-z), g = p(w,top,-z), h = p(-w,top,-z);
    quad(face,a,b,c,d); quad(face,f,e,h,g);
    quad(steel,b,f,g,c); quad(steel,e,a,d,h);
    quad(steel,d,c,g,h); quad(steel,e,f,b,a);
  }
  function flag(atS,side,print) {
    const p = frame(atS,side*6.52,-side*0.36);
    box((x,y,z) => p(x-side*0.435,y,z),-1.25,3.77,0.048,0.048);
    const [x,y,w,h] = kit(print);
    // The outside edge of each feather flag curves into the sprung tip.
    const row = (i,edge) => {
      const t = i/12, outer = edge*side>0;
      const bend = outer ? Math.pow(1-t,9) : 0;
      return p(edge*0.435*(1-bend*0.7), 3.77-t*3.26 + (outer ? 0.21 : 0)*t - 0.32*bend,
        (outer ? 0.11 : 0.01)*Math.sin(t*9+atS)*t);
    };
    for (let i=0; i<12; i++) {
      const area = [x,y+i*h/12,w,h/12];
      const a = row(i+1,-1), b = row(i+1,1), c = row(i,1), d = row(i,-1);
      quad(area,a,b,c,d);
    }
  }
  if (!index) box(frame(0,0),3.48,4.78,14.3,0.85,header);
  for (const side of [-1,1]) {
    if (!index) {
      const p = frame(0,side*6.65);
      box(p,-1.25,0.43,1.28,1.3);
      box(p,0.43,3.48-heightAt(0,side*5)+heightAt(0,0),1,0.85,kit(0));
      for (const off of [-36,-14,14,36]) flag(off,side,0);
      for (const off of [-25,25]) flag(off,side,1);
    } else {
      flag(s,side,index+1);
    }
    const run = tapeRun(index);
    for (let offset=-run; offset<=run; offset+=6) {
      if (!index && !offset) continue;
      const p = frame(s+offset,side*5.98);
      box(p,-1.25,0.97,0.052,0.052);
      if (offset===run || (!index && offset===-6)) continue;
      const q = frame(s+offset+6,side*5.98);
      const mid = frame(s+offset+3,side*5.98);
      const [from,to] = side<0 ? [p,q] : [q,p];
      for (const [a,h,b,k] of [[from,0.89,mid,0.78],[mid,0.78,to,0.89]])
        quad(tape,a(0,h-0.095),b(0,k-0.095),b(0,k),a(0,h));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  geo.computeVertexNormals(); geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo,mat);
  mesh.matrixAutoUpdate = false;
  return mesh;
}

export function eventProps() {
  const mat = propMaterial({ map: printAtlas(), rough:0.55, retro:true });
  mat.side = THREE.DoubleSide;
  return Array.from({length:SECTORS}, (_,i) => station(i*spacing,i,mat));
}

// Reserve room for low branches and chevrons either side of the course tape.
export function nearTimingPoint(s) {
  const gate = Math.round(s/spacing);
  return Math.abs(s-gate*spacing) < tapeRun(gate%SECTORS) + 3;
}
