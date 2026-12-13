import * as THREE from "three";

export const COURT_FOOTPRINT = Object.freeze({
  halfWidth: 7.35, far: -22.8, near: 7.55, runoff: 2.15,
});

function axis(min, max, step, edges) {
  const values = new Set([min, max, ...edges]);
  for (let v = min + step; v < max; v += step) values.add(v);
  return [...values].sort((a,b) => a-b);
}

export function createCourtGeometry() {
  const {halfWidth, far, near, runoff} = COURT_FOOTPRINT;
  // Bracket each colour change with vertices. The finish and flush runoff are
  // one continuous mesh: no overlapping slabs or z-fighting at grazing angles.
  const edges = bounds => bounds.flatMap(v => [v-.018, v+.018]);
  const xs = axis(-100,100,2,edges([-halfWidth-runoff,-halfWidth,halfWidth,halfWidth+runoff]));
  const zs = axis(-61,19,1.25,edges([far-runoff,far,near,near+runoff]));
  const plane = new THREE.PlaneGeometry(200,80,xs.length-1,zs.length-1);
  const points = plane.attributes.position, uv = plane.attributes.uv;
  const color = new THREE.Color();
  const court = new THREE.Color("#5a8378");
  const apron = new THREE.Color("#967c70");
  const surroundings = new THREE.Color("#626d6d");
  const rgb = [];
  for (let row = 0; row < zs.length; row++) {
    for (let col = 0; col < xs.length; col++) {
      const x = xs[col], z = zs[row], i = row * xs.length + col;
      points.setXYZ(i,x,-z-21,0);
      uv.setXY(i,(x+100)/200,(19-z)/80);
      const outside = Math.max(Math.abs(x)-halfWidth,far-z,z-near);
      color.copy(outside <= 0 ? court : outside <= runoff ? apron : surroundings);
      const flood = Math.exp(-((x/12)**2) - (((z+6)/24)**2));
      const grain = .014*Math.sin(x*1.23 + z*.44) + .016*Math.cos(z*.87-x*.53);
      const mouth = Math.exp(-((x/3.8)**2) - (((z-3.4)/2.7)**2));
      color.multiplyScalar(.76 + .23*flood + grain + .075*mouth);
      rgb.push(color.r,color.g,color.b);
    }
  }
  plane.setAttribute("color",new THREE.Float32BufferAttribute(rgb,3));
  return plane;
}

// Painted directly above the polymer. All strokes share one draw call.
export function createCourtPaint(goalZ) {
  const endZ = -17.5;
  const geometry = new THREE.PlaneGeometry(13.5, goalZ - endZ + 0.4);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -0.016, (goalZ + endZ) / 2);
  const paint = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { goalZ: {value: goalZ}, endZ: {value: endZ}, ink: {value: new THREE.Color(0xc9d9d1)} },
    vertexShader: `
      varying vec2 court;
      void main(){
        court = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float goalZ, endZ;
      uniform vec3 ink;
      varying vec2 court;
      float stroke(float d, float halfWidth){
        float pixel = max(fwidth(d), .001);
        return clamp((halfWidth + .5 * pixel - abs(d)) / pixel, 0., 1.)
             * min(1., 2. * halfWidth / pixel);
      }
      void main(){
        float x = abs(court.x), z = court.y;
        float goal = stroke(z-goalZ,.045) * step(x,6.58);
        float side = stroke(x-6.55,.04) * step(endZ,z) * step(z,goalZ);
        float box = max(stroke(x-5.1,.04)*step(goalZ-4.5,z)*step(z,goalZ),
                        stroke(z-goalZ+4.5,.04)*step(x,5.1));
        gl_FragColor = vec4(ink, .48 * max(goal,max(side,box)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  paint.name = "court-painted-boundaries";
  return paint;
}

export function createContactShadowGeometry(radius) {
  const positions = [0,0,0], colors = [1,1,1,1], indices = [];
  const steps = 24;
  for (const [ring,opacity] of [[.32,.82],[.66,.32],[1,0]]) {
    const first = positions.length/3;
    for (let i=0;i<steps;i++) {
      const a = Math.PI*2*i/steps;
      positions.push(radius*ring*Math.cos(a),radius*ring*Math.sin(a),0);
      colors.push(1,1,1,opacity);
      const j = first+i, next = first+(i+1)%steps;
      if (first===1) indices.push(0,j,next);
      else indices.push(j-steps,j,next,next,next-steps,j-steps);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,4));
  geometry.setIndex(indices);
  return geometry;
}

export function createFrameShadow(segments) {
  const positions = [], colors = [], indices = [];
  for (const {start, end} of segments) {
    const project = p => ({x:p.x + p.y, z:p.z - p.y / 3});
    const a = project(start), b = project(end);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (!len) continue;
    const base = positions.length / 3;
    for (const [point, height] of [[a,start.y],[b,end.y]]) {
      const feather = 0.055 + height * 0.09;
      for (const offset of [-1,0,1]) {
        positions.push(point.x + offset * feather * (b.z-a.z)/len, -0.011,
          point.z - offset * feather * (b.x-a.x)/len);
        colors.push(1,1,1, offset ? 0 : 0.26 / (1 + height * 0.42));
      }
    }
    indices.push(base,base+1,base+3, base+1,base+4,base+3,
      base+1,base+2,base+4, base+2,base+5,base+4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,4));
  geo.setIndex(indices);
  const mesh = new THREE.Mesh(geo,new THREE.MeshBasicMaterial({
    vertexColors:true, color:0x152529, transparent:true, side:THREE.DoubleSide, depthWrite:false,
  }));
  mesh.name = "raking-frame-shadow";
  return mesh;
}
