import * as THREE from "three";

const TERRACE_MAP = "/tools/goalkeeper-landscape/assets/environment/floodlit-terrace.webp";

// The terrace is in world space so the horizon, field markings and railings
// keep their perspective when the camera changes aspect or reacts to a save.
export function installTerrace(scene, loader = new THREE.TextureLoader()) {
  const width = 116;
  const geometry = new THREE.PlaneGeometry(width, 70, 1, 2);
  const vertices = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < vertices.count; i++) {
    if (uv.getY(i) === 0.5) {
      vertices.setY(i, -17.8);
      uv.setY(i, 0.32);
    }
  }
  const material = new THREE.MeshBasicMaterial({ fog: false, toneMapped: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "floodlit-terrace";
  mesh.position.set(0, 34.45, -42);
  mesh.visible = false;
  scene.add(mesh);
  let disposed = false;
  loader.load(TERRACE_MAP, texture => {
    if (disposed) { texture.dispose(); return; }
    texture.colorSpace = THREE.SRGBColorSpace;
    material.map = texture;
    material.needsUpdate = true;
    mesh.visible = true;
  }, undefined, () => { /* The procedural sky remains available offline. */ });
  return {
    resize(camera) {
      const distance = camera.position.z - mesh.position.z;
      const halfHeight = distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      mesh.scale.x = Math.max(1, halfHeight * camera.aspect * 2.03 / width);
      mesh.scale.y = (halfHeight + camera.position.y + 2) / 70;
      // Keep the foot of the stand on the same ground plane at all aspect ratios.
      mesh.position.y = 35 * mesh.scale.y - 0.55;
    },
    dispose() {
      disposed = true;
      scene.remove(mesh);
      material.map?.dispose();
      material.dispose();
      geometry.dispose();
    },
  };
}

export function createCourtGeometry() {
  const plane = new THREE.PlaneGeometry(200, 80, 120, 64);
  const points = plane.attributes.position;
  const colors = [];
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), z = -points.getY(i) - 21;
    const lit = Math.exp(-((x / 11) ** 2) - (((z + 4) / 25) ** 2));
    const sideLight = Math.exp(-(((x + 12) / 9) ** 2) - (((z + 22) / 14) ** 2));
    const tone = 0.56 + lit * 0.40 + sideLight * 0.15;
    colors.push(tone * 0.95, tone, tone * (1.03 - 0.09 * lit));
  }
  plane.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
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

export function createPerimeterRail() {
  const sections = 14, count = (sections + 1 + 2) * 2;
  const rail = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),
    new THREE.MeshStandardMaterial({color:0x6c767b,metalness:0.36,roughness:0.65}), count);
  rail.name = "perimeter-steel-railing";
  const transform = new THREE.Object3D();
  let i = 0;
  function place(x,y,z,w,h,d) {
    transform.position.set(x,y,z);
    transform.scale.set(w,h,d);
    transform.updateMatrix();
    rail.setMatrixAt(i++,transform.matrix);
  }
  for (const x of [-13,13]) {
    for (let n=0; n<=sections; n++) place(x,.43,3-3*n,.05,.86,.05);
    for (const y of [.32,.84]) place(x,y,-18,.065,.055,42);
  }
  return rail;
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
