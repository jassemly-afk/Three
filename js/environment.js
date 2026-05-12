// ============================================================================
//  environment.js - Industrial environment: stairs, pipes, pumps, valves,
//                   catwalks, perimeter bund, lamps, and tank farm layout.
// ============================================================================
import * as THREE from 'three';
import { Tank } from './tank.js';

// Shared material library
const M = {
  pipe:      new THREE.MeshStandardMaterial({ color: 0xb8c0cc, metalness: 0.85, roughness: 0.35 }),
  pipeHot:   new THREE.MeshStandardMaterial({ color: 0xcc5a3a, metalness: 0.6,  roughness: 0.5  }),
  steel:     new THREE.MeshStandardMaterial({ color: 0x7a8591, metalness: 0.75, roughness: 0.5  }),
  darkSteel: new THREE.MeshStandardMaterial({ color: 0x3c4452, metalness: 0.7,  roughness: 0.6  }),
  concrete:  new THREE.MeshStandardMaterial({ color: 0x4a5260, metalness: 0.0,  roughness: 0.95 }),
  yellow:    new THREE.MeshStandardMaterial({ color: 0xffc857, metalness: 0.6,  roughness: 0.4, emissive: 0x3a2a00 }),
  green:     new THREE.MeshStandardMaterial({ color: 0x3ddc97, metalness: 0.55, roughness: 0.4 }),
  red:       new THREE.MeshStandardMaterial({ color: 0xff4d6d, metalness: 0.55, roughness: 0.4 }),
  lampOn:    new THREE.MeshStandardMaterial({
    color: 0xfff1c0, emissive: 0xffd97a, emissiveIntensity: 1.2,
    metalness: 0.1, roughness: 0.2,
  }),
};

// -----------------------------------------------------------------------------
//  Small primitive helpers
// -----------------------------------------------------------------------------
function pipeBetween(a, b, radius = 0.18, mat = M.pipe) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geom = new THREE.CylinderGeometry(radius, radius, len, 16);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.copy(a).add(dir.multiplyScalar(0.5));
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize()
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function flange(pos, radius = 0.28) {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 0.08, 16),
    M.steel
  );
  m.position.copy(pos);
  return m;
}

// -----------------------------------------------------------------------------
//  Valve: a visible handwheel + body on a pipe
// -----------------------------------------------------------------------------
function makeValve(pos, color = M.red) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.45, 0.45),
    M.darkSteel
  );
  body.castShadow = true;
  g.add(body);
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8),
    M.steel
  );
  stem.position.y = 0.4;
  g.add(stem);
  const wheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.25, 0.04, 8, 20),
    color
  );
  wheel.rotation.x = Math.PI / 2;
  wheel.position.y = 0.65;
  g.add(wheel);
  // Spokes
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.03, 0.03),
      color
    );
    s.rotation.y = (i / 4) * Math.PI;
    s.position.y = 0.65;
    g.add(s);
  }
  g.position.copy(pos);
  return g;
}

// -----------------------------------------------------------------------------
//  Pump skid
// -----------------------------------------------------------------------------
function makePump(pos) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.25, 1.4),
    M.concrete
  );
  base.position.y = 0.125;
  base.castShadow = true; base.receiveShadow = true;
  g.add(base);

  const motor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.4, 1.6, 20),
    M.steel
  );
  motor.rotation.z = Math.PI / 2;
  motor.position.set(-0.5, 0.7, 0);
  motor.castShadow = true;
  g.add(motor);

  const casing = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 20, 16),
    M.darkSteel
  );
  casing.position.set(0.65, 0.7, 0);
  casing.castShadow = true;
  g.add(casing);

  // Suction & discharge stubs
  const sIn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.6, 12),
    M.pipe
  );
  sIn.position.set(0.65, 0.7, 0.7);
  sIn.rotation.x = Math.PI / 2;
  g.add(sIn);

  const sOut = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.6, 12),
    M.pipe
  );
  sOut.position.set(0.65, 1.3, 0);
  g.add(sOut);

  g.position.copy(pos);
  return g;
}

// -----------------------------------------------------------------------------
//  Spiral stairs wrapped around a tank shell
// -----------------------------------------------------------------------------
function makeSpiralStairs(radius, bottomY, topY, steps = 44) {
  const g = new THREE.Group();
  const totalTurn = Math.PI * 1.6; // 288°
  const stepH = (topY - bottomY) / steps;

  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * totalTurn;
    const y = bottomY + i * stepH;
    const tread = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.05, 0.35),
      M.steel
    );
    tread.position.set(
      Math.cos(a) * (radius + 0.55),
      y,
      Math.sin(a) * (radius + 0.55)
    );
    tread.rotation.y = -a;
    tread.castShadow = true;
    g.add(tread);

    // Handrail (outer)
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.9, 0.04),
      M.yellow
    );
    rail.position.set(
      Math.cos(a) * (radius + 0.9),
      y + 0.45,
      Math.sin(a) * (radius + 0.9)
    );
    g.add(rail);
  }

  // Continuous outer rail as a torus arc approximation
  const railCurve = new THREE.CatmullRomCurve3(
    Array.from({ length: 40 }, (_, i) => {
      const a = (i / 39) * totalTurn;
      return new THREE.Vector3(
        Math.cos(a) * (radius + 0.9),
        bottomY + (i / 39) * (topY - bottomY) + 0.9,
        Math.sin(a) * (radius + 0.9)
      );
    })
  );
  const railGeom = new THREE.TubeGeometry(railCurve, 64, 0.04, 8, false);
  const railMesh = new THREE.Mesh(railGeom, M.yellow);
  g.add(railMesh);

  return g;
}

// -----------------------------------------------------------------------------
//  Catwalk platform on top of tank
// -----------------------------------------------------------------------------
function makeTopCatwalk(radius, y) {
  const g = new THREE.Group();
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 2 + 1, 0.08, 1.0),
    M.steel
  );
  deck.position.y = y + 0.1;
  deck.castShadow = true;
  g.add(deck);

  // Handrails
  for (const z of [-0.5, 0.5]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(radius * 2 + 1, 0.04, 0.04),
      M.yellow
    );
    rail.position.set(0, y + 1.0, z);
    g.add(rail);
  }
  // Posts
  for (let i = -1; i <= 1; i++) {
    for (const z of [-0.5, 0.5]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.9, 0.04),
        M.yellow
      );
      post.position.set(i * (radius + 0.3), y + 0.55, z);
      g.add(post);
    }
  }
  return g;
}

// -----------------------------------------------------------------------------
//  Lamp post (industrial floodlight)
// -----------------------------------------------------------------------------
function makeLamp(pos) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.12, 6, 12),
    M.darkSteel
  );
  pole.position.y = 3;
  pole.castShadow = true;
  g.add(pole);
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.25, 0.5),
    M.lampOn
  );
  head.position.set(0, 6, 0.25);
  g.add(head);
  // Cheap hemisphere "glow"
  const light = new THREE.PointLight(0xffd97a, 4, 25, 2);
  light.position.set(0, 5.8, 0.25);
  g.add(light);
  g.position.copy(pos);
  return g;
}

// -----------------------------------------------------------------------------
//  Bund (containment wall) around a tank farm
// -----------------------------------------------------------------------------
function makeBund(corners, height = 1.2) {
  const g = new THREE.Group();
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(len, height, 0.4),
      M.concrete
    );
    wall.position.copy(a).add(dir.clone().multiplyScalar(0.5));
    wall.position.y = height / 2;
    wall.quaternion.setFromUnitVectors(
      new THREE.Vector3(1, 0, 0),
      dir.clone().normalize()
    );
    wall.receiveShadow = true;
    wall.castShadow = true;
    g.add(wall);
  }
  return g;
}

// =============================================================================
//  Public: buildTankFarm
// =============================================================================
/**
 * Build a tank farm containing N tanks plus pipelines, pumps, valves, stairs,
 * catwalks, bund, lamps. Returns { group, tanks: Tank[] }.
 *
 * tankDefs: Array<{ id, name, position:[x,z], radius, height, color, fluidDensity }>
 */
export function buildTankFarm(tankDefs) {
  const group = new THREE.Group();
  const tanks = [];

  // Create tanks
  for (const def of tankDefs) {
    const t = new Tank({
      id: def.id,
      name: def.name,
      radius: def.radius ?? 8,
      height: def.height ?? 14,
      color:  def.color  ?? 0xcdd6df,
      fluidDensity: def.fluidDensity ?? 740,
      position: new THREE.Vector3(def.position[0], 0, def.position[1]),
    });
    group.add(t.group);
    tanks.push(t);

    // Add stairs & catwalk & shell accessories per tank
    const stairs = makeSpiralStairs(t.cfg.radius, 0.8, 0.8 + t.cfg.height - 0.5);
    stairs.position.copy(t.group.position);
    group.add(stairs);

    const cat = makeTopCatwalk(t.cfg.radius, 0.8 + t.cfg.height);
    cat.position.copy(t.group.position);
    group.add(cat);

    // Outlet nozzle on shell at low height + riser to ground pipeline
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 1.0, 16),
      M.pipe
    );
    nozzle.rotation.z = Math.PI / 2;
    nozzle.position.set(t.cfg.radius + 0.5, 1.6, 0);
    nozzle.position.add(t.group.position);
    group.add(nozzle);
    group.add(flange(nozzle.position.clone().add(new THREE.Vector3(0.5, 0, 0))));
  }

  // -------------------------------------------------------------------------
  //  Pipe manifold along -Z axis connecting all tanks
  // -------------------------------------------------------------------------
  const manifoldZ = -24;
  const xs = tankDefs.map(d => d.position[0]);
  const xMin = Math.min(...xs) - 4;
  const xMax = Math.max(...xs) + 4;

  // Main header (large pipe)
  const headerA = new THREE.Vector3(xMin, 1.2, manifoldZ);
  const headerB = new THREE.Vector3(xMax, 1.2, manifoldZ);
  group.add(pipeBetween(headerA, headerB, 0.32, M.pipe));

  // Branches from each tank outlet down to header
  tankDefs.forEach((def, idx) => {
    const tx = def.position[0];
    const tz = def.position[1];
    const radius = (def.radius ?? 8);

    // Horizontal pipe from tank to manifold Z plane
    const a = new THREE.Vector3(tx + radius + 1.0, 1.6, tz);
    const elbow = new THREE.Vector3(tx, 1.6, tz);
    const down = new THREE.Vector3(tx, 1.6, manifoldZ);
    const toHeader = new THREE.Vector3(tx, 1.2, manifoldZ);

    group.add(pipeBetween(a, elbow, 0.22));
    group.add(pipeBetween(elbow, down, 0.22));
    group.add(pipeBetween(down, toHeader, 0.22));

    // Valve on each branch
    const valve = makeValve(new THREE.Vector3(tx, 1.6, tz - 2),
      idx % 2 === 0 ? M.red : M.green);
    group.add(valve);

    // Pump skid next to manifold
    group.add(makePump(new THREE.Vector3(tx, 0, manifoldZ - 4)));
  });

  // -------------------------------------------------------------------------
  //  Perimeter bund & lamps
  // -------------------------------------------------------------------------
  const R = Math.max(Math.abs(xMin), Math.abs(xMax)) + 8;
  const zFar = Math.min(...tankDefs.map(d => d.position[1])) - 14;
  const zNear = Math.max(...tankDefs.map(d => d.position[1])) + 14;

  const corners = [
    new THREE.Vector3(-R, 0, zFar),
    new THREE.Vector3( R, 0, zFar),
    new THREE.Vector3( R, 0, zNear),
    new THREE.Vector3(-R, 0, zNear),
  ];
  group.add(makeBund(corners, 1.4));

  // Lamp posts at corners + mid-edge
  const lampPositions = [
    new THREE.Vector3(-R + 2, 0, zFar + 2),
    new THREE.Vector3( R - 2, 0, zFar + 2),
    new THREE.Vector3( R - 2, 0, zNear - 2),
    new THREE.Vector3(-R + 2, 0, zNear - 2),
    new THREE.Vector3( 0,     0, zFar + 2),
    new THREE.Vector3( 0,     0, zNear - 2),
  ];
  for (const p of lampPositions) group.add(makeLamp(p));

  return { group, tanks };
}
