import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

export class Stage {
  constructor(canvas, opts = {}) {
    const o = { portrait: false, fov: 40, fovPortrait: 56, exposure: 1, bloom: [0.42, 0.28, 0.86], ...opts };
    this.opts = o;
    this.portrait = o.portrait;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false
    });
    this.renderer.setPixelRatio(1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = o.exposure;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(o.fov, 16 / 9, 0.05, 2500);

    const rt = new THREE.WebGLRenderTarget(1920, 1080, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1920, 1080), ...o.bloom);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.shared = {
      uTime: { value: 0 },
      uAnimTime: { value: 0 },
      uScale: { value: 1e3 },
      uRot: { value: 0 },
      uLineGain: { value: 1 },
      uEnv: { value: 0 }
    };
  }

  setSize(w, h, ss = 1) {
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    if (aspect < 1.35) {
      const t = Math.min(1, Math.max(0, (1.35 - aspect) / (1.35 - 9 / 16)));
      this.camera.fov = this.opts.fov + (this.opts.fovPortrait - this.opts.fov) * t;
    } else {
      this.camera.fov = this.opts.fov;
    }
    this.camera.updateProjectionMatrix();
    this.shared.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
    this.shared.uLineGain.value = ss;
  }
}

export class SubjectScene {
  constructor(subject, canvas, opts = {}) {
    this.subject = subject;
    this.opts = { palette: subject.defaultPalette, portrait: false, duration: subject.minDuration, ...opts };
    this.stage = new Stage(canvas, { ...(subject.stage || {}), portrait: this.opts.portrait });
    this.renderer = this.stage.renderer;
    this.scene = this.stage.scene;
    this.camera = this.stage.camera;
    this.inst = subject.create(this.stage, this.opts);
    this.counts = this.inst.counts;
    this.setDuration(this.opts.duration);
  }

  setDuration(duration) {
    this.duration = Math.max(this.subject.minDuration, duration);
    this.inst.setDuration?.(this.duration);
  }

  setSize(w, h, ss = 1) {
    this.stage.setSize(w, h, ss);
  }

  render(t, dt = 0.016, animT = t) {
    this.stage.shared.uTime.value = t;
    this.stage.shared.uAnimTime.value = animT;
    this.inst.update(t, dt, animT);
    this.stage.composer.render();
  }
}
