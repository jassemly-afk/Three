// Floating-roof tank 3D model with animated liquid & roof.
import * as THREE from "three";
import { Materials } from "./materials.js";
import { FloatingRoofPhysics } from "../physics.js";

export class TankModel {
  constructor(config) {
    this.config = config;
    this.group = new THREE.Group();
    this.group.position.set(...config.position);
    this.group.name = config.id;

    const { radius: R, height: H } = config;

    // --- Concrete containment bund (safety berm) ---
    const bundR = R + 4;
    const bund = new THREE.Mesh(
      new THREE.CylinderGeometry(bundR, bundR, 1.2, 48, 1, true),
      Materials.concrete.clone()
    );
    bund.position.y = 0.6; bund.receiveShadow = true;
    this.group.add(bund);
    const bundFloor = new THREE.Mesh(
      new THREE.CircleGeometry(bundR, 48),
      Materials.concrete.clone()
    );
    bundFloor.rotation.x = -Math.PI / 2;
    bundFloor.position.y = 0.02;
    bundFloor.receiveShadow = true;
    this.group.add(bundFloor);

    // --- Tank shell (open top for floating roof) ---
    const shellMat = Materials.steelShell.clone();
    shellMat.color = new THREE.Color(config.color ?? 0xb8c0c8);
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(R, R, H, 64, 1, true),
      shellMat
    );
    shell.position.y = H / 2;
    shell.castShadow = true; shell.receiveShadow = true;
    this.group.add(shell);
    this.shell = shell;

    // Tank bottom
    const bottom = new THREE.Mesh(
      new THREE.CircleGeometry(R, 64),
      Materials.steelDark.clone()
    );
    bottom.rotation.x = -Math.PI / 2;
    bottom.position.y = 0.05;
    bottom.receiveShadow = true;
    this.group.add(bottom);

    // Horizontal stiffener rings (visual detail)
    for (let i = 1; i <= 3; i++) {
      const ringY = (H / 4) * i;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(R + 0.08, 0.08, 8, 64),
        Materials.steelStripe
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ringY;
      this.group.add(ring);
    }

    // --- Floating roof ---
    // Slightly smaller radius than tank (seal between allows sliding)
    const roofR = R - 0.25;
    const roofGroup = new THREE.Group();
    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(roofR, roofR, 0.6, 48),
      Materials.steelStripe.clone()
    );
    roof.castShadow = true;
    roofGroup.add(roof);

    // Roof details: central vent, access hatch, guide pipes
    const vent = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 1.1, 16),
      Materials.paintRed
    );
    vent.position.y = 0.85;
    roofGroup.add(vent);
    const hatch = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.25, 0.9),
      Materials.paintYellow
    );
    hatch.position.set(roofR * 0.55, 0.42, 0);
    roofGroup.add(hatch);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 1.3, 8),
        Materials.steelDark
      );
      leg.position.set(Math.cos(a) * roofR * 0.7, 0.95, Math.sin(a) * roofR * 0.7);
      roofGroup.add(leg);
    }
    // Roof walkway rail around perimeter
    const rail = new THREE.Mesh(
      new THREE.TorusGeometry(roofR, 0.04, 8, 48),
      Materials.steelDark
    );
    rail.rotation.x = Math.PI / 2;
    rail.position.y = 1.1;
    roofGroup.add(rail);

    this.roofGroup = roofGroup;
    this.group.add(roofGroup);

    // --- Liquid surface (a disk placed at current liquid height) ---
    const liqColor = this._productColor(config.product);
    const liquid = new THREE.Mesh(
      new THREE.CircleGeometry(roofR - 0.1, 48),
      Materials.liquid(liqColor)
    );
    liquid.rotation.x = -Math.PI / 2;
    this.liquid = liquid;
    this.group.add(liquid);

    // --- External staircase (helical-ish) ---
    this._buildStairs(R, H);

    // --- Pipes & pumps ---
    this._buildPipework(R, H);

    // --- Label decal on tank shell ---
    this._buildLabel(R, H);

    // --- Physics ---
    this.physics = new FloatingRoofPhysics({
      mass: config.roofMass,
      stiffness: 150000,
      damping: 18000
    });

    // Initial level
    this.level = 0; // percent
    this.update(0.016, { level: 40, wind: 0 });
  }

  _productColor(product) {
    if (!product) return 0xd8b26a;
    const p = product.toLowerCase();
    if (p.includes("gasoline")) return 0xe0b36a;
    if (p.includes("diesel"))   return 0xc76b2e;
    if (p.includes("jet"))      return 0xb7c4cc;
    return 0xd8b26a;
  }

  _buildStairs(R, H) {
    const steps = 22;
    const stepH = H / steps;
    const stairGroup = new THREE.Group();
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 1.15;
      const x = Math.cos(a) * (R + 0.3);
      const z = Math.sin(a) * (R + 0.3);
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.05, 0.35),
        Materials.steelDark
      );
      step.position.set(x, i * stepH + 0.1, z);
      step.lookAt(0, step.position.y, 0);
      step.castShadow = true;
      stairGroup.add(step);
      if (i % 2 === 0) {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.03, 0.03, 1.0, 8),
          Materials.steelDark
        );
        post.position.set(x * 1.01, i * stepH + 0.5, z * 1.01);
        stairGroup.add(post);
      }
    }
    // Top landing
    const landing = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.05, 1.2),
      Materials.steelDark
    );
    const la = Math.PI * 1.15;
    landing.position.set(Math.cos(la) * (R + 0.6), H + 0.05, Math.sin(la) * (R + 0.6));
    landing.lookAt(0, landing.position.y, 0);
    stairGroup.add(landing);
    this.stairs = stairGroup;
    this.group.add(stairGroup);
  }

  _buildPipework(R, H) {
    const pipeGroup = new THREE.Group();
    // Inlet pipe (top)
    const inletVert = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 6, 16),
      Materials.pipe
    );
    inletVert.position.set(-R - 2, H - 1, 0);
    pipeGroup.add(inletVert);
    const inletHoriz = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 4, 16),
      Materials.pipe
    );
    inletHoriz.rotation.z = Math.PI / 2;
    inletHoriz.position.set(-R - 0.5, H - 0.5, 0);
    pipeGroup.add(inletHoriz);
    // Outlet pipe (bottom)
    const outlet = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 3, 16),
      Materials.pipe
    );
    outlet.rotation.z = Math.PI / 2;
    outlet.position.set(R + 1.5, 0.8, 0);
    pipeGroup.add(outlet);
    // Valve
    const valveBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.9, 0.9),
      Materials.paintRed
    );
    valveBody.position.set(R + 1.5, 0.8, 0);
    pipeGroup.add(valveBody);
    const valveWheel = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.07, 8, 24),
      Materials.steelDark
    );
    valveWheel.position.set(R + 1.5, 1.55, 0);
    pipeGroup.add(valveWheel);
    const valveStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.8, 8),
      Materials.steelDark
    );
    valveStem.position.set(R + 1.5, 1.2, 0);
    pipeGroup.add(valveStem);

    // Pump skid
    const pump = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.8, 1.0),
      Materials.paintYellow
    );
    pump.position.set(R + 3.5, 0.8, 0);
    pump.castShadow = true;
    pipeGroup.add(pump);
    const motor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 1.4, 16),
      Materials.steelDark
    );
    motor.rotation.z = Math.PI / 2;
    motor.position.set(R + 3.5, 1.45, 0);
    pipeGroup.add(motor);

    // Safety pressure relief stack (vertical)
    const relief = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, H + 3, 12),
      Materials.paintRed
    );
    relief.position.set(R * 0.6, (H + 3) / 2, -R * 0.6);
    pipeGroup.add(relief);

    this.pipework = pipeGroup;
    this.group.add(pipeGroup);
  }

  _buildLabel(R, H) {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#d8dce0"; ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = "#c33"; ctx.fillRect(0, 0, 512, 40);
    ctx.fillStyle = "#fff"; ctx.font = "bold 28px Inter, sans-serif";
    ctx.fillText("FLAMMABLE", 20, 30);
    ctx.fillStyle = "#111"; ctx.font = "bold 70px Inter, sans-serif";
    ctx.fillText(this.config.id, 20, 130);
    ctx.fillStyle = "#333"; ctx.font = "22px Inter, sans-serif";
    ctx.fillText(this.config.product || "", 20, 170);
    ctx.fillText(`Cap: ${this.config.capacity_m3.toLocaleString()} m³`, 20, 200);
    ctx.strokeStyle = "#111"; ctx.lineWidth = 4; ctx.strokeRect(4, 4, 504, 248);
    const tex = new THREE.CanvasTexture(c);
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 2),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0.1 })
    );
    plate.position.set(0, H * 0.55, R + 0.02);
    this.group.add(plate);
    this.labelPlate = plate;
  }

  // level: 0-100
  update(dt, { level, wind, clippingPlane }) {
    const { radius: R, height: H } = this.config;
    const targetY = (level / 100) * (H - 0.5) + 0.3;
    this.physics.setTarget(targetY);
    this.physics.setWind(wind);
    this.physics.step(dt);
    const y = Math.max(0.3, Math.min(H - 0.35, this.physics.y));
    this.roofGroup.position.y = y - 0.3;
    this.roofGroup.rotation.z = this.physics.sway;
    this.liquid.position.y = y - 0.05;
    this.level = level;

    // Apply clipping plane if cutaway mode
    if (clippingPlane) {
      this._applyClip([clippingPlane]);
    } else {
      this._applyClip(null);
    }

    // Tiny wind-induced tremor on pipework/stairs
    const tremor = Math.sin(performance.now() * 0.01) * wind * 0.0005;
    if (this.pipework) this.pipework.rotation.z = tremor;
    if (this.stairs)   this.stairs.rotation.y   = tremor * 0.5;
  }

  _applyClip(planes) {
    const apply = (m) => {
      if (!m.material) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        mat.clippingPlanes = planes;
        mat.clipShadows = !!planes;
        mat.needsUpdate = true;
      }
    };
    this.group.traverse(apply);
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose?.();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(m => m.dispose?.());
      }
    });
  }
}
