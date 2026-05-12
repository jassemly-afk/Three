// ============================================================================
//  tank.js - Floating-Roof Tank with realistic buoyancy physics
// ============================================================================
//  A Tank is a cylindrical steel shell containing a liquid volume. A floating
//  roof (steel pontoon deck) rides on the liquid surface. The roof's vertical
//  position is driven by a simple buoyancy model:
//
//    weight  = roofMass * g
//    buoyancy(h_submerged) = rho_fluid * g * (pi * r^2 * h_submerged)
//    at equilibrium: h_submerged = roofMass / (rho_fluid * pi * r^2)
//
//  We also model:
//   - Sloshing (small vertical oscillation damped toward equilibrium)
//   - Wind-induced horizontal sway (tiny, clamped)
//   - A guide-pole that keeps the roof centered
//
//  Units: meters, kilograms, seconds.
// ============================================================================
import * as THREE from 'three';

const G = 9.81; // m/s^2

// --------------------------------------------------------------------------
//  Material library (reused across tanks for performance)
// --------------------------------------------------------------------------
const mats = {
  shell: new THREE.MeshStandardMaterial({
    color: 0xcdd6df, metalness: 0.75, roughness: 0.38,
  }),
  shellStripe: new THREE.MeshStandardMaterial({
    color: 0x9ca7b3, metalness: 0.8, roughness: 0.5,
  }),
  roof: new THREE.MeshStandardMaterial({
    color: 0x8b96a3, metalness: 0.85, roughness: 0.42,
  }),
  foundation: new THREE.MeshStandardMaterial({
    color: 0x3a4454, roughness: 0.95, metalness: 0.0,
  }),
  liquid: new THREE.MeshStandardMaterial({
    color: 0x2b2416, metalness: 0.25, roughness: 0.55,
    transparent: true, opacity: 0.95,
  }),
  warningStripe: new THREE.MeshStandardMaterial({
    color: 0xffc857, metalness: 0.6, roughness: 0.4, emissive: 0x3a2a00,
  }),
  sensor: new THREE.MeshStandardMaterial({
    color: 0x38e1ff, emissive: 0x0a5a74, metalness: 0.3, roughness: 0.3,
  }),
};

// --------------------------------------------------------------------------
//  Text sprite helper (for tank ID labels)
// --------------------------------------------------------------------------
function makeTextSprite(text, opts = {}) {
  const { fg = '#e9f2ff', bg = 'rgba(11,18,32,0.88)', border = '#38e1ff' } = opts;
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  const r = 18;
  ctx.beginPath();
  ctx.moveTo(r, 2);
  ctx.arcTo(510, 2, 510, 126, r);
  ctx.arcTo(510, 126, 2, 126, r);
  ctx.arcTo(2, 126, 2, 2, r);
  ctx.arcTo(2, 2, 510, 2, r);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = fg;
  ctx.font = 'bold 64px "JetBrains Mono", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(8, 2, 1);
  return sprite;
}

// --------------------------------------------------------------------------
//  Tank class
// --------------------------------------------------------------------------
export class Tank {
  /**
   * @param {object} cfg
   *   id, name, radius, height, roofMass(kg), fluidDensity(kg/m3),
   *   position: THREE.Vector3
   */
  constructor(cfg) {
    this.cfg = Object.assign({
      id: 'T-001',
      name: 'Tank 1',
      radius: 8,
      height: 14,
      wallThickness: 0.15,
      roofMass: 28000,      // steel pontoon deck ~28 tons
      roofThickness: 0.45,  // visual pontoon height
      fluidDensity: 740,    // gasoline ~740 kg/m3
      position: new THREE.Vector3(0, 0, 0),
      color: 0xcdd6df,
    }, cfg);

    // State
    this.levelPct = 50;         // target fill, 0..100
    this._levelFiltered = 50;   // low-pass filtered to simulate pumping lag
    this.roofY = 0;             // current roof center Y (world)
    this.roofVY = 0;            // vertical velocity (slosh)
    this.windSway = new THREE.Vector3();

    // Build meshes
    this.group = new THREE.Group();
    this.group.position.copy(this.cfg.position);
    this.group.name = this.cfg.id;

    this._buildFoundation();
    this._buildShell();
    this._buildLiquid();
    this._buildFloatingRoof();
    this._buildSensors();
    this._buildLabel();

    // Derived physics values
    this._updateEquilibriumSubmergence();
  }

  _updateEquilibriumSubmergence() {
    const r = this.cfg.radius;
    const rho = this.cfg.fluidDensity;
    // At equilibrium, submerged depth of roof:
    //   h_s = roofMass / (rho * pi * r^2)
    this.eqSubmergence = this.cfg.roofMass / (rho * Math.PI * r * r);
  }

  // -------------------- Geometry builders --------------------

  _buildFoundation() {
    const r = this.cfg.radius;
    const geom = new THREE.CylinderGeometry(r + 0.8, r + 1.2, 0.8, 48);
    const mesh = new THREE.Mesh(geom, mats.foundation);
    mesh.position.y = 0.4;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.group.add(mesh);
  }

  _buildShell() {
    const { radius: r, height: h } = this.cfg;

    // Outer shell (open-top cylinder, double-sided so we can see inside)
    const shellMat = mats.shell.clone();
    shellMat.color.setHex(this.cfg.color);
    shellMat.side = THREE.DoubleSide;
    const shellGeom = new THREE.CylinderGeometry(r, r, h, 64, 1, true);
    const shell = new THREE.Mesh(shellGeom, shellMat);
    shell.position.y = 0.8 + h / 2;
    shell.castShadow = true;
    shell.receiveShadow = true;
    this.group.add(shell);
    this.shell = shell;

    // Horizontal stripes (riveted courses) for industrial detail
    for (let i = 1; i < 5; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r + 0.02, 0.06, 8, 64),
        mats.shellStripe
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.8 + (i / 5) * h;
      ring.castShadow = true;
      this.group.add(ring);
    }

    // Top rim
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(r, 0.18, 8, 64),
      mats.shellStripe
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.8 + h;
    this.group.add(rim);

    // Bottom dish
    const bottom = new THREE.Mesh(
      new THREE.CircleGeometry(r, 48),
      mats.foundation
    );
    bottom.rotation.x = -Math.PI / 2;
    bottom.position.y = 0.81;
    bottom.receiveShadow = true;
    this.group.add(bottom);
  }

  _buildLiquid() {
    const { radius: r, height: h } = this.cfg;
    const liqMat = mats.liquid.clone();
    const liq = new THREE.Mesh(
      new THREE.CylinderGeometry(r - 0.05, r - 0.05, 1, 64),
      liqMat
    );
    liq.position.y = 0.82; // will be set in update()
    this.group.add(liq);
    this.liquid = liq;
  }

  _buildFloatingRoof() {
    const { radius: r } = this.cfg;
    const rRoof = r - 0.2;
    const roofGroup = new THREE.Group();

    // Pontoon ring (outer buoyant ring)
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(rRoof - 0.5, 0.35, 12, 64),
      mats.roof
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0;
    ring.castShadow = true;
    roofGroup.add(ring);

    // Deck (flat disk)
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(rRoof, rRoof, this.cfg.roofThickness, 48),
      mats.roof
    );
    deck.castShadow = true;
    deck.receiveShadow = true;
    roofGroup.add(deck);

    // Central sump
    const sump = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 0.2, 24),
      mats.shellStripe
    );
    sump.position.y = this.cfg.roofThickness / 2 + 0.1;
    roofGroup.add(sump);

    // Radial drain lines (visual)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(rRoof - 0.8, 0.05, 0.08),
        mats.shellStripe
      );
      arm.position.set(
        Math.cos(a) * (rRoof - 0.8) / 2,
        this.cfg.roofThickness / 2 + 0.03,
        Math.sin(a) * (rRoof - 0.8) / 2
      );
      arm.rotation.y = a;
      roofGroup.add(arm);
    }

    // Anti-rotation guide pole (fixed to shell, roof slides along)
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, this.cfg.height + 1, 12),
      mats.shellStripe
    );
    pole.position.set(this.cfg.radius - 1.2, 0.8 + this.cfg.height / 2 + 0.5, 0);
    this.group.add(pole);

    this.roof = roofGroup;
    this.group.add(roofGroup);
  }

  _buildSensors() {
    const { radius: r, height: h } = this.cfg;
    // Level sensor on roof edge (blue LED)
    const sensor = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 16, 16),
      mats.sensor
    );
    sensor.position.set(r - 0.6, 0.25, 0);
    this.roof.add(sensor);

    // Stand-pipe on shell (pressure tap)
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 1.4, 12),
      mats.shellStripe
    );
    pipe.position.set(r + 0.15, 0.8 + h - 1.2, 0.5);
    pipe.rotation.z = Math.PI / 2;
    this.group.add(pipe);
  }

  _buildLabel() {
    const sprite = makeTextSprite(this.cfg.id);
    sprite.position.set(0, 0.8 + this.cfg.height + 3, 0);
    this.group.add(sprite);
    this.labelSprite = sprite;
  }

  // -------------------- Runtime API --------------------

  /** Set the target fill level (0..100). Filtering inside update() gives lag. */
  setLevel(pct) {
    this.levelPct = THREE.MathUtils.clamp(pct, 0, 100);
  }

  setFluidDensity(rho) {
    this.cfg.fluidDensity = rho;
    this._updateEquilibriumSubmergence();
  }

  /**
   * Advance the physics by dt seconds.
   * windVec is a small THREE.Vector2(x,z) world-space wind influence.
   */
  update(dt, windVec) {
    // Filter level toward target (simulate fluid inertia)
    const filterK = 1 - Math.exp(-dt / 2.5); // ~2.5s time constant
    this._levelFiltered += (this.levelPct - this._levelFiltered) * filterK;

    const { radius: r, height: h } = this.cfg;
    const fluidH = (this._levelFiltered / 100) * (h - 0.4); // keep 0.4m headspace
    const baseY = 0.82;

    // Resize liquid cylinder to current height
    if (fluidH > 0.01) {
      this.liquid.visible = true;
      this.liquid.scale.y = fluidH;
      this.liquid.position.y = baseY + fluidH / 2;
    } else {
      this.liquid.visible = false;
    }

    // Floating-roof physics:
    //  Equilibrium roof center = top of fluid - eqSubmergence + roofThickness/2
    const fluidTop = baseY + fluidH;
    const eqRoofY = fluidTop - this.eqSubmergence + this.cfg.roofThickness / 2;
    // Clamp: roof can't go below base or above shell top
    const minY = baseY + this.cfg.roofThickness / 2 + 0.05;
    const maxY = baseY + h - this.cfg.roofThickness / 2 - 0.05;
    const targetY = THREE.MathUtils.clamp(eqRoofY, minY, maxY);

    // Spring-damper toward targetY (models small slosh oscillation)
    const k = 12.0;   // stiffness
    const c = 4.5;    // damping
    const accel = k * (targetY - this.roofY) - c * this.roofVY;
    this.roofVY += accel * dt;
    this.roofY  += this.roofVY * dt;

    this.roof.position.y = this.roofY;

    // Wind sway (tiny lateral on roof & label)
    if (windVec) {
      const swayAmp = 0.015 * windVec.length();
      const t = performance.now() * 0.001;
      const sx = Math.sin(t * 1.3) * swayAmp * windVec.x;
      const sz = Math.sin(t * 0.9 + 1.7) * swayAmp * windVec.y;
      this.roof.position.x = sx;
      this.roof.position.z = sz;
    }
  }

  /** Current world Y of roof top (for HUD positioning). */
  getRoofWorldTop() {
    const y = this.roofY + this.cfg.roofThickness / 2;
    return this.group.position.clone().add(new THREE.Vector3(0, y, 0));
  }

  /** Volume in m^3 based on current (filtered) level. */
  getVolumeM3() {
    const { radius: r, height: h } = this.cfg;
    const fluidH = (this._levelFiltered / 100) * (h - 0.4);
    return Math.PI * r * r * fluidH;
  }

  /** Max capacity m^3. */
  getCapacityM3() {
    const { radius: r, height: h } = this.cfg;
    return Math.PI * r * r * (h - 0.4);
  }

  /** Highlight this tank (e.g. when selected). */
  setHighlighted(on) {
    const emissive = on ? 0x0a2a3a : 0x000000;
    this.shell.material.emissive = new THREE.Color(emissive);
    this.shell.material.emissiveIntensity = on ? 0.6 : 0;
    this.shell.material.needsUpdate = true;
  }
}
