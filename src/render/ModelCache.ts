import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const templateCache = new Map<string, THREE.Group>();
const pendingLoads = new Map<string, Promise<THREE.Group>>();

export interface FitModelOptions {
  /** Tuotantolaitoksen leveys ruutuina pelissä (esim. 3) */
  targetWidth?: number;
  /** Tuotantolaitoksen syvyys ruutuina pelissä (esim. 3) */
  targetDepth?: number;
  /** Kuinka monen ruudun kokoiseksi .glb on mallinnettu Blenderissä (3x3 -> 3) */
  authoredTiles?: number;
  /** Hienosäätökerroin koolle (oletus 1) */
  scaleMultiplier?: number;
  /** Keskittää mallin X/Z-suunnassa, jos Blenderin origo ei ole keskellä */
  autoCenterXZ?: boolean;
  /** Nostaa mallin alareunan tasoon Y = 0, jos origo ei ole pohjassa */
  autoGroundY?: boolean;
}

function resolveAssetUrl(relativePath: string): string {
  const cleanPath = relativePath.replace(/^\.?\//, '');
  return `./${cleanPath}`;
}

/** Palauttaa kloonin heti synkronisesti, jos malli on jo ladattu muistiin */
export function getCachedModelClone(relativePath: string): THREE.Group | null {
  const tpl = templateCache.get(relativePath);
  return tpl ? tpl.clone(true) : null;
}

/** Lataa .glb-mallin kerran välimuistiin ja palauttaa siitä uuden kloonin */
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
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
            }
          });

          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          box.getSize(size);
          console.info(
            `[ModelCache] Ladattu ${relativePath} | koko=(${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)}) minY=${box.min.y.toFixed(3)}`
          );

          templateCache.set(relativePath, root);
          pendingLoads.delete(relativePath);
          resolve(root);
        },
        undefined,
        (err) => {
          pendingLoads.delete(relativePath);
          console.warn(`[ModelCache] Virhe ladattaessa ${url}:`, err);
          reject(err);
        }
      );
    });
    pendingLoads.set(relativePath, promise);
  }

  return promise.then((tpl) => tpl.clone(true));
}

/** Sovittaa kloonatun mallin tontin kokoon (esim. 3x3 tai 2x2) */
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
