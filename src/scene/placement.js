import * as THREE from "three";

// Registration marks live on the painted surface, including the reversed
// plane on the back. Intersect an unbounded plane so the hand may leave the
// leather and return without losing its grip at a rounded corner.
export function createRegistration(art, camera) {
  const normal = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const point = new THREE.Vector3();
  const screen = new THREE.Vector2();
  const plane = new THREE.Plane();
  const ray = new THREE.Raycaster();
  const size = new THREE.Vector3();
  let width, height;

  function update(w, h) {
    width = w;
    height = h;
    art.updateWorldMatrix(true, false);
    if (!art.geometry.boundingBox) art.geometry.computeBoundingBox();
    art.geometry.boundingBox.getSize(size);
    normal.set(0, 0, 1).transformDirection(art.matrixWorld);
    origin.setFromMatrixPosition(art.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(normal, origin);
  }

  function project(x, y) {
    point.set((x - 0.5) * size.x, (0.5 - y) * size.y, 0).applyMatrix4(art.matrixWorld).project(camera);
    return { x: (point.x + 1) * width * 0.5, y: (1 - point.y) * height * 0.5 };
  }

  function unproject(x, y) {
    screen.set(2 * x / width - 1, 1 - 2 * y / height);
    ray.setFromCamera(screen, camera);
    if (!ray.ray.intersectPlane(plane, point)) return null;
    art.worldToLocal(point);
    return { x: point.x / size.x + 0.5, y: 0.5 - point.y / size.y };
  }

  return { update, project, unproject };
}
