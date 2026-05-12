// Scene manager: sets up Three.js renderer, scene, camera controls, tank instances, view presets.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Environment } from "./environment.js";
import { TankModel } from "./tank.js";

export class SceneManager {
  constructor(container, tanksConfig) {
    this.container = container;
    this.tanksConfig = tanksConfig;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true, powerPreference: "high-performance"
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.localClippingEnabled = true;
    container.appendChild(this.renderer.domElement);

    // Scene & camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a1420);
    this.camera = new THREE.PerspectiveCamera(
      45, window.innerWidth / window.innerHeight, 0.5, 1000
    );
    this.camera.position.set(40, 28, 55);
    this.camera.lookAt(0, 6, 0);

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 180;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.target.set(0, 6, 0);

    // Environment
    this.env = new Environment(this.scene);

    // Tanks
    this.tanks = new Map();
    for (const cfg of tanksConfig) {
      const t = new TankModel(cfg);
      this.scene.add(t.group);
      this.tanks.set(cfg.id, t);
    }

    // Clipping plane for cutaway view
    this.clipPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
    this.cutawayActive = false;
    this.cutawayTankId = null;

    // Focus tank (for HUD positioning)
    this.focusId = tanksConfig[0].id;

    // Raycaster for click-to-select
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.renderer.domElement.addEventListener("pointerdown", (e) => this._onPick(e));

    window.addEventListener("resize", () => this._onResize());

    this._clock = new THREE.Clock();
  }

  _onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  _onPick(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.intersectObjects([...this.tanks.values()].map(t => t.group), true);
    if (hit.length) {
      let o = hit[0].object;
      while (o && !this.tanks.has(o.name)) o = o.parent;
      if (o && this.tanks.has(o.name)) {
        this._onPickCallback?.(o.name);
      }
    }
  }
  onPick(cb) { this._onPickCallback = cb; }

  setFocusTank(id) {
    this.focusId = id;
    // Update cutaway plane to pass through chosen tank
    const t = this.tanks.get(id);
    if (t) {
      const p = t.group.position;
      // Plane normal along -X, offset so plane passes through tank center
      this.clipPlane.normal.set(1, 0, 0);
      this.clipPlane.constant = -p.x;
    }
  }

  setWeather(w) { this.env.setWeather(w); }
  setWind(w)    { this.env.setWind(w); }

  setCutaway(on) {
    this.cutawayActive = on;
    this.cutawayTankId = on ? this.focusId : null;
  }

  setView(preset) {
    const focus = this.tanks.get(this.focusId);
    const fp = focus ? focus.group.position : new THREE.Vector3(0, 0, 0);
    const H = focus ? focus.config.height : 14;
    switch (preset) {
      case "overview":
        this._flyCamera(new THREE.Vector3(40, 28, 55), new THREE.Vector3(0, 6, 0));
        this.setCutaway(false);
        break;
      case "top":
        this._flyCamera(new THREE.Vector3(fp.x + 0.1, H * 4, fp.z + 0.1), new THREE.Vector3(fp.x, 0, fp.z));
        this.setCutaway(false);
        break;
      case "inspect":
        this._flyCamera(
          new THREE.Vector3(fp.x + 12, H * 0.8, fp.z + 12),
          new THREE.Vector3(fp.x, H * 0.5, fp.z)
        );
        this.setCutaway(false);
        break;
      case "section":
        this._flyCamera(
          new THREE.Vector3(fp.x + 18, H * 0.7, fp.z + 2),
          new THREE.Vector3(fp.x, H * 0.4, fp.z)
        );
        this.setCutaway(true);
        break;
    }
  }

  _flyCamera(target, look) {
    // Simple tween (linear interpolation across ~40 frames)
    const startPos = this.camera.position.clone();
    const startTarget = this.controls.target.clone();
    const dur = 600; const t0 = performance.now();
    const step = () => {
      const t = Math.min((performance.now() - t0) / dur, 1);
      const e = t < 0.5 ? 2*t*t : -1 + (4-2*t)*t; // easeInOut
      this.camera.position.lerpVectors(startPos, target, e);
      this.controls.target.lerpVectors(startTarget, look, e);
      this.controls.update();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // readings: Map<tankId, {level, temp, pressure, flow}>
  update(readings) {
    const dt = this._clock.getDelta();
    this.env.update(dt);
    this.controls.update();
    const wind = this.env.wind;
    for (const [id, t] of this.tanks) {
      const r = readings.get(id);
      const level = r ? r.level : 0;
      const clip = (this.cutawayActive && this.cutawayTankId === id) ? this.clipPlane : null;
      t.update(dt, { level, wind, clippingPlane: clip });
    }
    this.renderer.render(this.scene, this.camera);
  }

  // Returns screen coords for HUD above focused tank
  getHudScreenPosition() {
    const t = this.tanks.get(this.focusId);
    if (!t) return null;
    const v = new THREE.Vector3(0, t.config.height + 3, 0);
    v.add(t.group.position);
    v.project(this.camera);
    const x = (v.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
    // Hide when behind camera
    const visible = v.z < 1 && v.z > -1;
    return { x, y, visible };
  }
}
