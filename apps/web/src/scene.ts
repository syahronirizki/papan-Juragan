import {
  BoxGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';

const MAX_DELTA_SECONDS = 0.1;
const TURN_PER_SECOND = 0.6;

/** Draws one lit, turning cube. The caller owns it and must call the returned function to free it. */
export function mountCube(canvas: HTMLCanvasElement): () => void {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 0.1, 20);
  camera.position.set(0, 1.6, 4);
  camera.lookAt(0, 0, 0);

  const sun = new DirectionalLight(0xffe2b0, 3);
  sun.position.set(2, 4, 3);
  const geometry = new BoxGeometry(1.4, 1.4, 1.4);
  const material = new MeshStandardMaterial({ color: 0x1d4e9e, roughness: 0.35 });
  const cube = new Mesh(geometry, material);
  cube.rotation.y = 0.6;
  scene.add(new HemisphereLight(0xf3f7f5, 0x6b4a2b, 1.5), sun, cube);

  const resizer = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  });
  resizer.observe(canvas);

  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let last = performance.now();
    renderer.setAnimationLoop((now) => {
      const delta = Math.min(Math.max(now - last, 0) / 1000, MAX_DELTA_SECONDS);
      last = now;
      cube.rotation.y += delta * TURN_PER_SECOND;
      renderer.render(scene, camera);
    });
  }

  return () => {
    resizer.disconnect();
    renderer.setAnimationLoop(null);
    geometry.dispose();
    material.dispose();
    renderer.dispose();
  };
}
