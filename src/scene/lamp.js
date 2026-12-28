import * as THREE from "three";

// A jointed reading sconce kept above the tallest folio. The warm wall
// wash and the pool on the wood share its position. Illumination of the
// bindings comes from the atelier's existing large area light.
export const SHADE_POSITION = [-2.13, 2.91, -0.34];

export function createReadingLight(poolMap) {
  const lamp = new THREE.Group();
  lamp.name = "night-lamp";
  const brass = new THREE.MeshStandardMaterial({
    color: 0xf3bb63, roughness: 0.27, metalness: 0.84, emissive: 0x4b2f0d
  });
  const fitting = new THREE.MeshStandardMaterial({ color: 0x362319, metalness: 0.61, roughness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x10563c, roughness: 0.24, metalness: 0.24, emissive: 0x08714b, emissiveIntensity: 0.72
  });
  const opal = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.41, 0.72), side: THREE.DoubleSide });
  const V = THREE.Vector3;
  const up = new V(0, 1, 0);
  const origin = new V(...SHADE_POSITION);

  function part(parent, geometry, finish, position) {
    const piece = new THREE.Mesh(geometry, finish);
    piece.position.copy(position);
    parent.add(piece);
    return piece;
  }
  function connect(a, b, radius, finish = brass) {
    const axis = b.clone().sub(a);
    const arm = part(lamp, new THREE.CylinderGeometry(radius, radius, axis.length(), 20),
      finish, a.clone().lerp(b, 0.5));
    arm.quaternion.setFromUnitVectors(up, axis.normalize());
  }
  function turn(parent, profile, finish) {
    const path = profile.map(([radius, height]) => new THREE.Vector2(radius, height));
    return part(parent, new THREE.LatheGeometry(path, 48), finish, new V());
  }

  const mount = new V(-2.91, 2.82, -1.14);
  const elbow = new V(-2.73, 2.93, -0.53);
  const socket = new V(-2.20, 3.083, -0.37);
  const boss = turn(lamp, [[0.17, -0.02], [0.17, 0.02], [0.147, 0.036], [0.14, 0.062],
    [0.125, 0.062], [0.101, 0.052], [0.08, 0.079], [0.043, 0.089], [0.04, 0.135], [0, 0.135]], brass);
  boss.position.copy(mount);
  boss.rotation.x = Math.PI / 2;
  mount.z += 0.096;
  connect(mount, elbow, 0.029);
  connect(elbow, socket, 0.019);
  connect(mount.clone().add(new V(0, -0.07, 0)), elbow, 0.011, fitting);
  connect(elbow.clone().add(new V(0, -0.052, 0)), socket.clone().add(new V(0, -0.024, 0)), 0.009);
  for (const joint of [elbow, socket]) {
    part(lamp, new THREE.SphereGeometry(0.053, 16, 12), brass, joint);
    connect(joint, joint.clone().add(new V(0, 0, 0.065)), 0.022, fitting);
  }
  const hood = new THREE.Group();
  hood.name = "opal-and-emerald-shade";
  hood.position.copy(origin);
  hood.rotation.set(-0.23, 0, 0.385);
  lamp.add(hood);
  turn(hood, [[0.284, -0.066], [0.27, -0.051], [0.235, -0.004], [0.216, 0.047],
    [0.19, 0.078], [0.137, 0.099], [0.09, 0.103], [0.062, 0.117]], glass);
  turn(hood, [[0.28, -0.078], [0.292, -0.071], [0.291, -0.062], [0.274, -0.054]], brass);
  turn(hood, [[0.093, 0.102], [0.099, 0.113], [0.077, 0.125], [0.048, 0.132],
    [0.05, 0.147], [0.04, 0.16], [0.035, 0.189], [0, 0.19]], brass);
  turn(hood, [[0, -0.112], [0.12, -0.107], [0.222, -0.097], [0.281, -0.078]], opal);
  const pool = part(lamp, new THREE.PlaneGeometry(3.9, 1.72), new THREE.MeshBasicMaterial({
    map: poolMap, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.58
  }), new V(-1.41, 0.475, 0));
  pool.rotation.x = -Math.PI * 0.5;
  return lamp;
}
