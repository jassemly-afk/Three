// ============================================================================
//  scene.js - Core Three.js scene: renderer, camera, controls, lighting, sky
// ============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';

export class SceneManager {
  constructor(container) {
    this.container = container;
    this._initRenderer();
    this._initScene();
    this._initCamera();
    this._initControls();
    this._initLights();
    this._initSky();
    this._initGround();

    this._clock = new THREE.Clock();
    this._onResize = this._onResize.bind(this);
    window.addEventListener('resize', this._onResize);
    this._onResize();
  }

  _initRenderer() {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(renderer.domElement);
    this.renderer = renderer;
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1220);
    this.scene.fog = new THREE.Fog(0x0b1220, 180, 520);
  }

  _initCamera() {
    const camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / window.innerHeight,
      0.1,
      2000
    );
    camera.position.set(55, 42, 75);
    this.camera = camera;
  }

  _initControls() {
    const controls = new OrbitControls(this.camera, this.renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 8;
    controls.maxDistance = 260;
    controls.maxPolarAngle = Math.PI * 0.495; // prevent underground view
    controls.target.set(0, 8, 0);
    this.controls = controls;
  }

  _initLights() {
    // Hemisphere for soft ambient sky fill
    const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x20304a, 0.55);
    hemi.position.set(0, 100, 0);
    this.scene.add(hemi);

    // Key sun-light
    const sun = new THREE.DirectionalLight(0xffe8c6, 2.2);
    sun.position.set(70, 120, 60);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 400;
    const sz = 100;
    sun.shadow.camera.left = -sz;
    sun.shadow.camera.right = sz;
    sun.shadow.camera.top = sz;
    sun.shadow.camera.bottom = -sz;
    sun.shadow.bias = -0.00015;
    this.scene.add(sun);
    this.sun = sun;

    // Fill rim light (cool)
    const rim = new THREE.DirectionalLight(0x6aa8ff, 0.35);
    rim.position.set(-60, 40, -50);
    this.scene.add(rim);
  }

  _initSky() {
    const sky = new Sky();
    sky.scale.setScalar(1500);
    const u = sky.material.uniforms;
    u['turbidity'].value = 6;
    u['rayleigh'].value = 1.8;
    u['mieCoefficient'].value = 0.005;
    u['mieDirectionalG'].value = 0.8;

    const phi = THREE.MathUtils.degToRad(90 - 32); // sun elevation
    const theta = THREE.MathUtils.degToRad(135);
    const sunPos = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    u['sunPosition'].value.copy(sunPos);
    this.scene.add(sky);
    this.sky = sky;
  }

  _initGround() {
    const groundGeo = new THREE.PlaneGeometry(800, 800, 1, 1);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x1a2233,
      roughness: 0.95,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Concrete pads / grid overlay for industrial look
    const gridHelper = new THREE.GridHelper(400, 80, 0x2a3d60, 0x1a2c49);
    gridHelper.position.y = 0.01;
    gridHelper.material.opacity = 0.5;
    gridHelper.material.transparent = true;
    this.scene.add(gridHelper);
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  /**
   * Smoothly animate camera + controls target to a new position.
   */
  setView(preset) {
    const presets = {
      overview: { pos: [55, 42, 75], target: [0, 8, 0] },
      top:      { pos: [0.01, 120, 0.01], target: [0, 0, 0] },
      inspect:  { pos: [22, 14, 22], target: [0, 6, 0] },
      section:  { pos: [0.01, 10, 40], target: [0, 6, 0] },
    };
    const p = presets[preset] || presets.overview;
    this._animateCamera(
      new THREE.Vector3(...p.pos),
      new THREE.Vector3(...p.target),
      900
    );
  }

  _animateCamera(toPos, toTarget, durationMs = 900) {
    const startPos = this.camera.position.clone();
    const startTarget = this.controls.target.clone();
    const t0 = performance.now();
    const ease = (x) => 1 - Math.pow(1 - x, 3);
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / durationMs);
      const e = ease(k);
      this.camera.position.lerpVectors(startPos, toPos, e);
      this.controls.target.lerpVectors(startTarget, toTarget, e);
      this.controls.update();
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }

  /**
   * Call this each frame. Returns { dt, elapsed } in seconds.
   */
  update() {
    const dt = this._clock.getDelta();
    const elapsed = this._clock.elapsedTime;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    return { dt, elapsed };
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
  }
}
