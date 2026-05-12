// Environment: sky, lighting, ground, weather (clouds / storm), rain particles
import * as THREE from "three";

export class Environment {
  constructor(scene) {
    this.scene = scene;
    this.clock = 0;

    // Hemisphere + directional lighting (industrial golden hour-ish)
    this.hemi = new THREE.HemisphereLight(0x9ccfff, 0x1a1f28, 0.55);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffe6b8, 1.1);
    this.sun.position.set(50, 80, 30);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const s = 80;
    this.sun.shadow.camera.left = -s;
    this.sun.shadow.camera.right = s;
    this.sun.shadow.camera.top = s;
    this.sun.shadow.camera.bottom = -s;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 250;
    this.sun.shadow.bias = -0.0005;
    scene.add(this.sun);

    // Ambient fill
    scene.add(new THREE.AmbientLight(0x334455, 0.3));

    // Sky dome (simple gradient)
    const skyGeo = new THREE.SphereGeometry(600, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        top:    { value: new THREE.Color(0x1b4a7a) },
        bottom: { value: new THREE.Color(0xf1d7b8) },
        cloud:  { value: 0.0 }
      },
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec3 vWorld;
        uniform vec3 top; uniform vec3 bottom; uniform float cloud;
        void main() {
          float h = normalize(vWorld).y * 0.5 + 0.5;
          vec3 sky = mix(bottom, top, smoothstep(0.0, 1.0, h));
          // cloudy wash
          sky = mix(sky, vec3(0.68, 0.72, 0.78), cloud * smoothstep(0.2, 0.8, h));
          gl_FragColor = vec4(sky, 1.0);
        }`
    });
    this.sky = new THREE.Mesh(skyGeo, skyMat);
    scene.add(this.sky);
    this.skyMat = skyMat;

    // Ground
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.95, metalness: 0.0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Road/asphalt stripes suggestion
    const pad = new THREE.Mesh(
      new THREE.CircleGeometry(90, 64),
      new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.9 })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.01;
    pad.receiveShadow = true;
    scene.add(pad);

    // Rain particles (hidden until storm)
    const rainCount = 2500;
    const pos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      pos[i*3+0] = (Math.random() - 0.5) * 200;
      pos[i*3+1] = Math.random() * 80;
      pos[i*3+2] = (Math.random() - 0.5) * 200;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({
      color: 0xaecbe6, size: 0.15, transparent: true, opacity: 0
    }));
    scene.add(this.rain);

    // Fog (distance haze)
    scene.fog = new THREE.Fog(0x9bb4c8, 120, 450);

    this.weather = "clear";
    this.wind = 4;
  }

  setWeather(kind) {
    this.weather = kind;
    if (kind === "clear") {
      this.skyMat.uniforms.top.value.set(0x1b4a7a);
      this.skyMat.uniforms.bottom.value.set(0xf1d7b8);
      this.skyMat.uniforms.cloud.value = 0.0;
      this.sun.intensity = 1.1;
      this.hemi.intensity = 0.55;
      this.scene.fog.color.set(0x9bb4c8);
      this.scene.fog.near = 150; this.scene.fog.far = 500;
      this.rain.material.opacity = 0;
    } else if (kind === "cloudy") {
      this.skyMat.uniforms.top.value.set(0x3f5a74);
      this.skyMat.uniforms.bottom.value.set(0xb5c2cf);
      this.skyMat.uniforms.cloud.value = 0.65;
      this.sun.intensity = 0.6;
      this.hemi.intensity = 0.7;
      this.scene.fog.color.set(0x8998a8);
      this.scene.fog.near = 100; this.scene.fog.far = 400;
      this.rain.material.opacity = 0;
    } else if (kind === "storm") {
      this.skyMat.uniforms.top.value.set(0x2a3440);
      this.skyMat.uniforms.bottom.value.set(0x55606c);
      this.skyMat.uniforms.cloud.value = 0.95;
      this.sun.intensity = 0.25;
      this.hemi.intensity = 0.6;
      this.scene.fog.color.set(0x4e5864);
      this.scene.fog.near = 60; this.scene.fog.far = 260;
      this.rain.material.opacity = 0.7;
    }
  }

  setWind(ws) { this.wind = ws; }

  update(dt) {
    this.clock += dt;
    // Rain falls
    if (this.rain.material.opacity > 0) {
      const pos = this.rain.geometry.attributes.position.array;
      const fall = 45 * dt;
      const horiz = this.wind * 0.4 * dt;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i+1] -= fall;
        pos[i]   += horiz;
        if (pos[i+1] < 0) {
          pos[i+1] = 80;
          pos[i]   = (Math.random() - 0.5) * 200;
          pos[i+2] = (Math.random() - 0.5) * 200;
        }
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
  }
}
