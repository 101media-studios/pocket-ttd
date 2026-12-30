import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const templateCache = new Map<string, THREE.Group>();
const pendingLoads = new Map<string, Promise<THREE.Group>>();

export interface FitModelOptions {
  targetWidth?: number;
  targetDepth?: number;
  authoredTiles?: number;
  scaleMultiplier?: number;
  autoCenterXZ?: boolean;
  autoGroundY?: boolean;
}

function resolveAssetUrl(relativePath: string): string {
  const cleanPath = relativePath.replace(/^\.?\//, '');
  return `./${cleanPath}`;
}

export function getCachedModelClone(relativePath: string): THREE.Group | null {
  const tpl = templateCache.get(relativePath);
  return tpl ? tpl.clone(true) : null;
}

export function loadModelClone(relativePath: string): Promise<THREE.Group> {
  const cached = templateCache.get(relativePath);
  if (cached) {
    return Promise.resolve(cached.clone(true));
  }

  let promise = pendingLoads.get(relativePath);
  if (!promise) {
    const url = resolveAssetUrl(relativePath);
    promise = new Promise<THREE.Group>((resolve, reject) => {
      loader.load(
        url,
        (gltf) => {
          const root = gltf.scene;
          root.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
              obj.userData.sharedAsset = true;
            }
          });

          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          box.getSize(size);
          console.info(
            `[ModelCache] Loaded ${relativePath} | size=(${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)}) minY=${box.min.y.toFixed(3)}`
          );

          templateCache.set(relativePath, root);
          pendingLoads.delete(relativePath);
          resolve(root);
        },
        undefined,
        (err) => {
          pendingLoads.delete(relativePath);
          console.warn(`[ModelCache] Failed to load ${url}:`, err);
          reject(err);
        }
      );
    });
    pendingLoads.set(relativePath, promise);
  }

  return promise.then((tpl) => tpl.clone(true));
}

export function fitModelToFootprint(model: THREE.Group, opts: FitModelOptions = {}): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(model);

  if (opts.autoCenterXZ || opts.autoGroundY) {
    const box = new THREE.Box3().setFromObject(model);
    const center = new THREE.Vector3();
    box.getCenter(center);

    if (opts.autoCenterXZ) {
      model.position.x -= center.x;
      model.position.z -= center.z;
    }
    if (opts.autoGroundY) {
      model.position.y -= box.min.y;
    }
  }

  const authored = opts.authoredTiles ?? 3;
  let scale = 1;
  if (opts.targetWidth && opts.targetDepth) {
    scale = Math.min(opts.targetWidth / authored, opts.targetDepth / authored);
  }
  if (opts.scaleMultiplier) {
    scale *= opts.scaleMultiplier;
  }
  wrapper.scale.setScalar(scale);

  return wrapper;
}
