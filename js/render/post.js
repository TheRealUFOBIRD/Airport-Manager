// Post-processing chain per quality preset.
//   low:    none (direct render, tone mapping by the renderer)
//   medium: RenderPass -> UnrealBloom -> OutputPass -> FXAA
//   high:   RenderPass -> GTAO -> UnrealBloom -> OutputPass -> SMAA
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

/** GTAO that skips sky, glass, overlays and ghosts (objects flagged userData.noAO). */
class FilteredGTAOPass extends GTAOPass {
  overrideVisibility() {
    super.overrideVisibility();
    this.scene.traverse((o) => {
      if (o.userData.noAO || (o.material && o.material.transparent && !o.material.depthWrite)) o.visible = false;
    });
  }
}

export class PostChain {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.composer = null; this.bloom = null; this.fxaa = null; this.gtao = null;
    this.quality = 'low';
  }

  build(quality, width, height, pixelRatio) {
    this.dispose();
    this.quality = quality;
    if (quality === 'low') return;
    const r = this.renderer;
    const rt = new THREE.WebGLRenderTarget(width * pixelRatio, height * pixelRatio, { type: THREE.HalfFloatType });
    const composer = new EffectComposer(r, rt);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (quality === 'high') {
      const gtao = new FilteredGTAOPass(this.scene, this.camera, width * pixelRatio, height * pixelRatio);
      gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: 12, distanceFallOff: 1.0 });
      gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      gtao.blendIntensity = 0.85;
      composer.addPass(gtao);
      this.gtao = gtao;
    }
    const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.2, 0.45, 1.0);
    composer.addPass(bloom);
    this.bloom = bloom;
    composer.addPass(new OutputPass());
    if (quality === 'high') {
      composer.addPass(new SMAAPass(width * pixelRatio, height * pixelRatio));
    } else {
      const fxaa = new ShaderPass(FXAAShader);
      fxaa.uniforms.resolution.value.set(1 / (width * pixelRatio), 1 / (height * pixelRatio));
      composer.addPass(fxaa);
      this.fxaa = fxaa;
    }
    this.composer = composer;
  }

  setSize(width, height, pixelRatio) {
    if (!this.composer) return;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    if (this.fxaa) this.fxaa.uniforms.resolution.value.set(1 / (width * pixelRatio), 1 / (height * pixelRatio));
  }

  /** night 0..1 -> bloom stronger / lower threshold at night. */
  setNight(night) {
    if (!this.bloom) return;
    this.bloom.strength = 0.16 + night * 0.62;
    this.bloom.threshold = 1.0 - night * 0.35;
    this.bloom.radius = 0.4 + night * 0.15;
  }

  render(dt) {
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (!this.composer) return;
    for (const p of this.composer.passes) p.dispose?.();
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
    this.composer = null; this.bloom = null; this.fxaa = null; this.gtao = null;
  }
}
