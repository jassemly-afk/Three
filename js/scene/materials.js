// Shared PBR materials for industrial look
import * as THREE from "three";

export const Materials = {
  steelShell: new THREE.MeshStandardMaterial({
    color: 0xb8c0c8, metalness: 0.85, roughness: 0.45
  }),
  steelDark: new THREE.MeshStandardMaterial({
    color: 0x4a5058, metalness: 0.9, roughness: 0.35
  }),
  steelStripe: new THREE.MeshStandardMaterial({
    color: 0x8a93a0, metalness: 0.7, roughness: 0.55
  }),
  paintRed: new THREE.MeshStandardMaterial({
    color: 0xbf3a30, metalness: 0.3, roughness: 0.6
  }),
  paintYellow: new THREE.MeshStandardMaterial({
    color: 0xe0b020, metalness: 0.3, roughness: 0.6
  }),
  pipe: new THREE.MeshStandardMaterial({
    color: 0x707882, metalness: 0.85, roughness: 0.4
  }),
  concrete: new THREE.MeshStandardMaterial({
    color: 0x6c6f73, roughness: 0.95, metalness: 0.0
  }),
  // Liquid surface (for tank interior when cutaway, and for filling shader)
  liquid(color) {
    return new THREE.MeshPhysicalMaterial({
      color, roughness: 0.15, metalness: 0.0,
      transmission: 0.25, thickness: 2.5,
      clearcoat: 0.8, clearcoatRoughness: 0.2,
      transparent: true, opacity: 0.85, side: THREE.DoubleSide
    });
  }
};
