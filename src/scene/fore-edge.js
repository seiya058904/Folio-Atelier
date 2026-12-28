import * as THREE from "three";
import { ease, stepSpring } from "../motion.js";

// The volume is now lying on its back. A curved cloth support, in local
// book space, gives the back board a contact shadow at any trim or bulk.
function clothSupport(rig) {
  const width = rig.base.width * rig.trimScale;
  const height = rig.base.height * rig.trimScale;
  const support = new THREE.PlaneGeometry(17, 20, 64, 1);
  const pos = support.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const bend = Math.max(0, -pos.getX(i) - 1.15);
    pos.setZ(i, bend * bend * 0.46);
  }
  const cloth = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const size = new THREE.Vector2(width / 2, height / 2);
  cloth.onBeforeCompile = (shader) => {
    shader.uniforms.trim = { value: size };
    shader.vertexShader = "varying vec2 textile;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\ntextile = position.xy;"
    );
    shader.fragmentShader = "varying vec2 textile; uniform vec2 trim;\n" + shader.fragmentShader.replace(
      "#include <opaque_fragment>", `
        vec2 point = textile;
        float d = length(max(abs(point) - trim, vec2(0.)));
        float near = 1. - .85 * exp(-d * 25.);
        float far = 1. - .67 * exp(-length(max(abs(point - vec2(.06,.024)) - trim, vec2(0.))) * 7.);
        float stripe = point.y + point.x * .48 + .2;
        float spot = exp(-dot(point - vec2(-.22,-.64), point - vec2(-.22,-.64)) * .75);
        float daylight = .34 + .50 * spot + .25 * smoothstep(-.62,.24,stripe);
        daylight *= 1. - .3 * smoothstep(.36,.53,abs(fract(stripe*.74)-.5));
        vec2 seed = gl_FragCoord.xy;
        float tooth = fract(52.982 * fract(dot(seed, vec2(.06711056, .00583715))));
        outgoingLight = mix(vec3(.006,.022,.026), vec3(.074,.211,.176), daylight * daylight)
          * near * far * (.894 + .22 * tooth);
        #include <opaque_fragment>
      `
    );
  };
  const surface = new THREE.Mesh(support, cloth);
  surface.name = "velvet-cradle";
  surface.position.z = -rig.base.depth * rig.data.structure.bulk * 0.5 - 0.039;
  surface.renderOrder = -3;
  rig.motion.add(surface);
  return {
    move(roll) { cloth.opacity = ease.smooth((roll - 0.54) / 0.45); },
    dispose() { surface.removeFromParent(); support.dispose(); cloth.dispose(); }
  };
}

// Local +Y runs across the painting, +Z is the front board. The camera
// looks over the shoulders of the two boards, almost along the cut.
export function edgeCamera(rotation, home, view) {
  const direction = new THREE.Vector3(1, -0.018, 0.34).normalize().applyQuaternion(rotation);
  view.turn = Math.atan2(direction.x, direction.z) - home.theta;
  view.tilt = Math.acos(direction.y) - home.phi;
}

export function createFanView(rig, picture, camera, ui, wake, reduced, duration) {
  const up = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.root.quaternion);
  const pose = new THREE.PerspectiveCamera();
  const support = clothSupport(rig);
  const box = new THREE.Box3();
  const cut = new THREE.Box3();
  const point = new THREE.Vector3();
  const pinch = { value: 0, velocity: 0 };
  let enlarge = false, lens = 0, pan = 0, span = 0, panned = false;
  let fan, pressure = 0, held = false;
  let travel = 0, roll = 0, reveal = 0;
  let wanted = true, auto = true;
  let bounds = ui.measure();

  function tilt() {
    camera.up.set(0, 1, 0).lerp(up, roll).normalize();
    support.move(roll);
    rig.layRibbon(roll);
  }

  return {
    get ready() { return Boolean(fan); },
    get active() { return wanted; },
    get amount() { return pinch.value; },
    get roll() { return roll; },
    get done() { return !wanted && travel === 0; },
    resize() { bounds = ui.measure(); },
    magnify(value) {
      enlarge = value;
      wake();
    },
    pan(pixels) {
      if (!enlarge || !span) return;
      pan = THREE.MathUtils.clamp(pan + pixels / span, -1, 1);
      panned = true;
      wake();
    },
    set(value, dragging = false) {
      if (!wanted) return;
      pressure = THREE.MathUtils.clamp(value, 0, 1);
      auto = false;
      held = dragging;
      wake();
    },
    close() {
      if (!wanted) return;
      pressure = 0;
      wanted = auto = held = enlarge = false;
      wake();
    },
    step(dt) {
      const last = travel;
      const previous = lens;
      lens = reduced ? +enlarge : THREE.MathUtils.clamp(lens + (enlarge ? dt : -dt) * 2.55, 0, 1);
      const changed = lens !== previous || panned;
      panned = false;
      travel = reduced ? +wanted : THREE.MathUtils.clamp(travel + dt * (wanted ? 1 / duration : -1.55), 0, 1);
      roll = ease.smoother(travel);
      if (travel !== last) tilt();

      if (!fan && wanted && !rig.fastened && !rig.inCase && rig.frontPivot.rotation.y > -0.001) {
        fan = rig.fanEdge(picture);
      }
      if (!fan) return wanted || travel !== last;
      if (auto && travel === 1) {
        reveal = reduced ? 1 : Math.min(1, reveal + dt / 1.08);
        pressure = ease.smoother(reveal);
        if (reveal === 1) auto = false;
      }
      const before = pinch.value;
      let moving = false;
      if (held || reduced || !travel) {
        pinch.value = pressure;
        pinch.velocity = 0;
      } else {
        moving = stepSpring(pinch, pressure, wanted ? 105 : 225, wanted ? 18 : 26, dt, 0.0005);
        pinch.value = Math.min(1, Math.max(0, pinch.value));
      }
      fan.bend(pinch.value);
      rig.frontPivot.rotation.y = -fan.angle * pinch.value;
      if (before !== pinch.value || travel !== last || reduced) ui.frame(pinch.value, travel === 1);
      return moving || auto || changed || travel !== last || before !== pinch.value;
    },
    frame(width, height) {
      const { base, root, trimScale: trim, data } = rig;
      const w = base.width * trim / 2;
      const h = base.height * trim / 2;
      const d = base.depth * data.structure.bulk / 2 + 0.034;
      const rise = (fan?.rise || 0) * pinch.value;
      // Work out the real projected margins. Never stretch a thin book just
      // to fill the frame. The lens pulls back only as the fan needs it.
      pose.copy(camera);
      pose.zoom = 1;
      pose.clearViewOffset();
      pose.updateMatrixWorld();
      box.makeEmpty();
      root.updateWorldMatrix(true, false);
      for (const x of [-w, w]) for (const y of [-h, h]) {
        for (const z of [-d, d + (x > 0 ? rise : 0)]) {
          box.expandByPoint(point.set(x, y, z).applyMatrix4(root.matrixWorld).project(pose));
        }
      }
      if (data.details.ribbon.show) {
        box.expandByPoint(point.set(-w * 0.6, -h * (data.details.ribbon.double ? 1.4 : 1.3), d * 0.65)
          .applyMatrix4(root.matrixWorld).project(pose));
      }
      const { min, max } = box;
      const usable = Math.max(70, bounds.bottom - bounds.top);
      const zoom = Math.min(1.74 / (max.x - min.x), 1.75 * usable / (height * (max.y - min.y)));
      const whole = {
        zoom,
        shift: (min.x + max.x) * width * zoom / 4,
        lift: (height - bounds.top - bounds.bottom) / 2 - (min.y + max.y) * height * zoom / 4
      };
      if (!lens) return whole;
      // Fit the *painted* cut, not the diagonal across the cover. Keep the
      // entire painting accessible across a horizontal drag at any trim.
      cut.makeEmpty();
      for (const y of [-h, h]) for (const z of [-d + 0.03, d + rise - 0.03]) {
        cut.expandByPoint(point.set(w - 0.02 * trim, y, z).applyMatrix4(root.matrixWorld).project(pose));
      }
      const close = Math.max(zoom, Math.min(zoom * (width < height ? 3.5 : 2.15),
        1.82 * usable / (height * (cut.max.y - cut.min.y))));
      span = Math.max(0, (cut.max.x - cut.min.x) * width * close / 4 - width * 0.43);
      const t = ease.smoother(lens);
      const x = (cut.min.x + cut.max.x) * width * close / 4;
      const y = (cut.min.y + cut.max.y) * height * close / 4;
      return {
        zoom: THREE.MathUtils.lerp(whole.zoom, close, t),
        shift: THREE.MathUtils.lerp(whole.shift, x + span * pan, t),
        lift: THREE.MathUtils.lerp(whole.lift, (height - bounds.top - bounds.bottom) / 2 - y, t)
      };
    },
    dispose() {
      fan?.dispose();
      support.dispose();
      if (fan) rig.frontPivot.rotation.y = 0;
      roll = 0;
      tilt();
      ui.finish();
    }
  };
}
