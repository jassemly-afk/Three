// ============================================================================
//  weather.js - Weather effects: wind, clouds, rain, sky presets
// ============================================================================
//  Provides a WeatherSystem that:
//   - Maintains a wind vector (THREE.Vector2) used by tanks for sway
//   - Spawns volumetric-ish clouds as scattered semi-transparent sprites
//   - Can rain with a simple GPU particle system (Points + BufferGeometry)
//   - Adjusts sun intensity / sky haze per preset
//
//  The SCADA UI passes the current wind speed (m/s) and preset label.
// ============================================================================
import * as THREE from 'three';

// -----------------------------------------------------------------------------
//  Cloud sprite texture generated procedurally (no external asset required)
// -----------------------------------------------------------------------------
function makeCloudTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 120);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.4, 'rgba(240,245,255,0.45)');
  grad.addColorStop(1.0, 'rgba(200,210,230,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  // a few noise puffs
  for (let i = 0; i < 24; i++) {
    const x = 40 + Math.random() * 180;
    const y = 40 + Math.random() * 180;
    const r = 30 + Math.random() * 50;
    const g2 = ctx.createRadialGradient(x, y, 4, x, y, r);
    g2.addColorStop(0, 'rgba(255,255,255,0.35)');
    g2.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// -----------------------------------------------------------------------------
//  WeatherSystem
// -----------------------------------------------------------------------------
export class WeatherSystem {
  constructor(sceneManager) {
    this.sm = sceneManager;
    this.scene = sceneManager.scene;
    this.wind = new THREE.Vector2(1, 0.2); // x,z
    this.windSpeed = 4;                     // m/s
    this.preset = 'clear';
    this._cloudTex = makeCloudTexture();

    this._buildClouds();
    this._buildRain();

    this.setPreset('clear');
  }

  // -------------------------------------------------------------------------
  //  Clouds: scattered big sprites drifting with the wind
  // -------------------------------------------------------------------------
  _buildClouds() {
    this.cloudGroup = new THREE.Group();
    const count = 18;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this._cloudTex,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const s = new THREE.Sprite(mat);
      const r = 160 + Math.random() * 140;
      const a = Math.random() * Math.PI * 2;
      s.position.set(
        Math.cos(a) * r,
        90 + Math.random() * 60,
        Math.sin(a) * r
      );
      const sc = 60 + Math.random() * 50;
      s.scale.set(sc, sc * 0.55, 1);
      s.userData.speed = 0.6 + Math.random() * 0.8;
      this.cloudGroup.add(s);
    }
    this.scene.add(this.cloudGroup);
  }

  // -------------------------------------------------------------------------
  //  Rain: Points particle system
  // -------------------------------------------------------------------------
  _buildRain() {
    const count = 2500;
    const geom = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const range = 260;
    for (let i = 0; i < count; i++) {
      pos[i * 3 + 0] = (Math.random() - 0.5) * range;
      pos[i * 3 + 1] = Math.random() * 80 + 20;
      pos[i * 3 + 2] = (Math.random() - 0.5) * range;
      vel[i * 3 + 0] = 0;
      vel[i * 3 + 1] = -20 - Math.random() * 15;
      vel[i * 3 + 2] = 0;
    }
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('velocity', new THREE.BufferAttribute(vel, 3));

    const mat = new THREE.PointsMaterial({
      color: 0x9ec6ff,
      size: 0.22,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.rain = new THREE.Points(geom, mat);
    this.rain.userData.range = range;
    this.scene.add(this.rain);
  }

  // -------------------------------------------------------------------------
  //  Presets
  // -------------------------------------------------------------------------
  setPreset(name) {
    this.preset = name;
    const sm = this.sm;

    switch (name) {
      case 'clear':
        if (sm.sun) sm.sun.intensity = 2.2;
        sm.renderer.toneMappingExposure = 0.95;
        this.scene.fog.color.set(0x0b1220);
        this.scene.fog.near = 220; this.scene.fog.far = 600;
        this._targetCloudOpacity = 0.18;
        this._targetRainOpacity = 0.0;
        break;
      case 'cloudy':
        if (sm.sun) sm.sun.intensity = 1.1;
        sm.renderer.toneMappingExposure = 0.75;
        this.scene.fog.color.set(0x3a4356);
        this.scene.fog.near = 140; this.scene.fog.far = 480;
        this._targetCloudOpacity = 0.75;
        this._targetRainOpacity = 0.0;
        break;
      case 'storm':
        if (sm.sun) sm.sun.intensity = 0.55;
        sm.renderer.toneMappingExposure = 0.55;
        this.scene.fog.color.set(0x1a1e2a);
        this.scene.fog.near = 60; this.scene.fog.far = 320;
        this._targetCloudOpacity = 0.9;
        this._targetRainOpacity = 0.9;
        break;
    }
  }

  setWindSpeed(ms) {
    this.windSpeed = Math.max(0, ms);
    // Keep current wind direction, scale magnitude
    const dir = this.wind.lengthSq() > 1e-4
      ? this.wind.clone().normalize()
      : new THREE.Vector2(1, 0);
    this.wind.copy(dir.multiplyScalar(this.windSpeed));
  }

  getWindVec() { return this.wind.clone(); }

  // -------------------------------------------------------------------------
  //  Per-frame update
  // -------------------------------------------------------------------------
  update(dt) {
    // Smoothly lerp cloud/rain opacity toward preset targets
    this.cloudGroup.children.forEach((c, i) => {
      const m = c.material;
      m.opacity += ((this._targetCloudOpacity ?? 0.18) * (0.6 + (i % 5) * 0.08) - m.opacity) * Math.min(1, dt * 1.5);

      // Drift with wind
      c.position.x += this.wind.x * dt * 0.6 * c.userData.speed;
      c.position.z += this.wind.y * dt * 0.6 * c.userData.speed;
      // Wrap around
      const R = 260;
      if (c.position.x >  R) c.position.x = -R;
      if (c.position.x < -R) c.position.x =  R;
      if (c.position.z >  R) c.position.z = -R;
      if (c.position.z < -R) c.position.z =  R;
    });

    // Rain
    const mat = this.rain.material;
    mat.opacity += ((this._targetRainOpacity ?? 0) - mat.opacity) * Math.min(1, dt * 2);

    if (mat.opacity > 0.02) {
      const pos = this.rain.geometry.attributes.position;
      const vel = this.rain.geometry.attributes.velocity;
      const range = this.rain.userData.range;
      const arr = pos.array;
      const varr = vel.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 0] += (varr[i + 0] + this.wind.x * 0.4) * dt;
        arr[i + 1] += varr[i + 1] * dt;
        arr[i + 2] += (varr[i + 2] + this.wind.y * 0.4) * dt;
        if (arr[i + 1] < 0.5) {
          // Respawn high up
          arr[i + 0] = (Math.random() - 0.5) * range;
          arr[i + 1] = 60 + Math.random() * 40;
          arr[i + 2] = (Math.random() - 0.5) * range;
        }
      }
      pos.needsUpdate = true;
    }
  }
}
