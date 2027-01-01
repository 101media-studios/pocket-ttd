import * as THREE from 'three';

const YAW_ANGLES = [
  Math.PI * 0.25,
  Math.PI * 0.75,
  Math.PI * 1.25,
  Math.PI * 1.75
];
const PITCH_RAD = THREE.MathUtils.degToRad(35.264);
const CAMERA_DISTANCE = 260;

export class IsoCamera {
  public readonly camera: THREE.OrthographicCamera;
  public readonly target = new THREE.Vector3();

  private frustumSize = 28;
  private minFrustum = 10;
  private maxFrustum = 120;
  private yawIndex = 0;
  private currentYaw = YAW_ANGLES[0];
  private targetYaw = YAW_ANGLES[0];
  private mapWidth: number;
  private mapHeight: number;
  private aspect: number;

  constructor(mapWidth: number, mapHeight: number, aspect: number) {
    this.mapWidth = mapWidth;
    this.mapHeight = mapHeight;
    this.aspect = aspect;

    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      0.1,
      900
    );

    this.setMapBounds(mapWidth, mapHeight);
  }

  public getFrustumSize(): number {
    return this.frustumSize;
  }

  public setMapBounds(mapWidth: number, mapHeight: number): void {
    this.mapWidth = mapWidth;
    this.mapHeight = mapHeight;
    this.maxFrustum = Math.min(220, Math.max(70, Math.max(mapWidth, mapHeight) * 0.65));
    this.frustumSize = THREE.MathUtils.clamp(this.frustumSize, this.minFrustum, this.maxFrustum);
    this.target.set(mapWidth * 0.5, 1, mapHeight * 0.5);
    this.updateProjection();
    this.updateCameraTransform();
  }

  public resize(width: number, height: number): void {
    this.aspect = width / Math.max(1, height);
    this.updateProjection();
  }

  public panByScreenDelta(dxPx: number, dyPx: number, viewportHeight: number): void {
    const worldPerPx = this.frustumSize / Math.max(1, viewportHeight);
    const right = new THREE.Vector3();
    const forward = new THREE.Vector3();

    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    right.crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

    this.target.addScaledVector(right, -dxPx * worldPerPx);
    this.target.addScaledVector(forward, dyPx * worldPerPx * 1.45);
    this.clampTarget();
    this.updateCameraTransform();
  }

  public zoomByFactor(factor: number): void {
    this.frustumSize = THREE.MathUtils.clamp(
      this.frustumSize * factor,
      this.minFrustum,
      this.maxFrustum
    );
    this.updateProjection();
  }

  public rotate90(): void {
    this.yawIndex = (this.yawIndex + 1) % YAW_ANGLES.length;
    this.targetYaw = YAW_ANGLES[this.yawIndex];
  }

  public update(dt: number): void {
    let diff = this.targetYaw - this.currentYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    if (Math.abs(diff) > 0.001) {
      this.currentYaw += diff * Math.min(1, dt * 10);
      this.updateCameraTransform();
    }
  }

  private clampTarget(): void {
    this.target.x = THREE.MathUtils.clamp(this.target.x, 2, this.mapWidth - 2);
    this.target.z = THREE.MathUtils.clamp(this.target.z, 2, this.mapHeight - 2);
  }

  private updateProjection(): void {
    this.camera.left = (-this.frustumSize * this.aspect) / 2;
    this.camera.right = (this.frustumSize * this.aspect) / 2;
    this.camera.top = this.frustumSize / 2;
    this.camera.bottom = -this.frustumSize / 2;
    this.camera.updateProjectionMatrix();
  }

  private updateCameraTransform(): void {
    const horiz = Math.cos(PITCH_RAD) * CAMERA_DISTANCE;
    const vert = Math.sin(PITCH_RAD) * CAMERA_DISTANCE;

    this.camera.position.set(
      this.target.x + Math.cos(this.currentYaw) * horiz,
      this.target.y + vert,
      this.target.z + Math.sin(this.currentYaw) * horiz
    );
    this.camera.lookAt(this.target);
  }
}
