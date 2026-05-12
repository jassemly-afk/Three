// Simple buoyancy / damped-spring physics for floating roof.
// Target Y position = bottom + liquidHeight, where liquidHeight = (level/100) * tankHeight
// Roof uses a critically-damped spring to smoothly track target.

export class FloatingRoofPhysics {
  constructor({ mass = 30000, stiffness = 120000, damping = 14000 }) {
    this.mass = mass;
    this.k = stiffness;
    this.c = damping;
    this.y = 0;      // current roof Y (relative to tank bottom)
    this.v = 0;      // velocity
    this.target = 0; // desired liquid surface height
    this.wind = 0;   // lateral sway impulse (horizontal wobble)
    this.sway = 0;
    this.swayV = 0;
  }
  setTarget(y) { this.target = y; }
  setWind(ws) { this.wind = ws; }
  step(dt) {
    // clamp dt to avoid instability on tab resume
    const h = Math.min(dt, 1 / 30);
    // Spring-damper toward target
    const dy = this.target - this.y;
    const F = this.k * dy - this.c * this.v;
    const a = F / this.mass;
    this.v += a * h;
    this.y += this.v * h;

    // Lateral sway from wind (tiny amplitude so the roof "breathes")
    const swayTarget = Math.sin(performance.now() * 0.0007) * this.wind * 0.002;
    const sF = 40 * (swayTarget - this.sway) - 8 * this.swayV;
    this.swayV += sF * h;
    this.sway += this.swayV * h;
  }
}
