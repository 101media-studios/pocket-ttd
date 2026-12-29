import * as THREE from 'three';
import './style.css';

// Minimal Phase 0 smoke test to verify Three.js WebGL + mobile HUD on device
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLDivElement;

uiRoot.innerHTML = `
  <div class="hud-pill">
    <span>$18,400</span>
    <span>May 1930</span>
    <span>1x</span>
  </div>
`;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#2d4a3e');

const frustumSize = 10;
const aspect = window.innerWidth / window.innerHeight;
const camera = new THREE.OrthographicCamera(
  (-frustumSize * aspect) / 2,
  (frustumSize * aspect) / 2,
  frustumSize / 2,
  -frustumSize / 2,
  0.1,
  100
);
camera.position.set(10, 10, 10);
camera.lookAt(0, 0, 0);

const sun = new THREE.DirectionalLight(0xfff7e6, 1.8);
sun.position.set(8, 16, 6);
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x5c4d3c, 0.75));

// Placeholder faceted grass block
const tile = new THREE.Mesh(
  new THREE.BoxGeometry(3, 0.6, 3),
  new THREE.MeshStandardMaterial({ color: 0x6ba347, flatShading: true, roughness: 0.88 })
);
scene.add(tile);

window.addEventListener('resize', () => {
  const newAspect = window.innerWidth / window.innerHeight;
  camera.left = (-frustumSize * newAspect) / 2;
  camera.right = (frustumSize * newAspect) / 2;
  camera.top = frustumSize / 2;
  camera.bottom = -frustumSize / 2;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function animate(): void {
  requestAnimationFrame(animate);
  tile.rotation.y += 0.004;
  renderer.render(scene, camera);
}

animate();
