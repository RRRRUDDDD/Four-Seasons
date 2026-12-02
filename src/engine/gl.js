import * as THREE from "three";

export const GLSL_NOISE = /* glsl */ `
  float a_hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float a_noise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(a_hash(i), a_hash(i + vec2(1, 0)), f.x), mix(a_hash(i + vec2(0, 1)), a_hash(i + vec2(1, 1)), f.x), f.y);
  }
  float a_fbm(vec2 p){ float v = 0.0, a = 0.5; for (int k = 0; k < 5; k++){ v += a * a_noise(p); p *= 2.03; a *= 0.5; } return v; }
`;

export const POINT_FRAG = /* glsl */ `
  varying vec3 vCol; varying float vAlpha; varying float vKind;
  void main(){
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float d = dot(q, q);
    if (d > 1.0) discard;
    float a = vKind > 0.5 ? exp(-d * 7.0) : exp(-d * 2.6);
    gl_FragColor = vec4(vCol, a * vAlpha);
  }
`;

export function material(vertexShader, fragmentShader, uniforms, blending = THREE.AdditiveBlending) {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending
  });
}

export function geometry(attrs) {
  const geo = new THREE.BufferGeometry();
  for (const [name, [arr, size]] of Object.entries(attrs)) {
    geo.setAttribute(name, new THREE.Float32BufferAttribute(arr, size));
  }
  return geo;
}

export function addObj(scene, obj, order = 0) {
  obj.frustumCulled = false;
  obj.renderOrder = order;
  scene.add(obj);
  return obj;
}

export function canvasTex(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
