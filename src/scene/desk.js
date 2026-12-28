import * as THREE from "three";
import { makeStationery } from "./stationery.js";

// The leather inset and its timber surround share the inclined plane of
// the binding. Its procedural bevel is antialiased in desk coordinates.
// Letter, pen and binding cast into the same directional shadow map.
export function createDesk(windowLight, wake) {
  const group = new THREE.Group();
  group.name = "reading-desk";
  group.visible = false;
  const wood = { value: null }, dark = { value: 0 };
  const pad = { value: null }, ready = { value: 0 };
  function prepare() {
    if (pad.value) return;
    pad.value = new THREE.TextureLoader().load(
      new URL("../../assets/writing-pad.webp", import.meta.url).href,
      () => { ready.value = 1; wake(); }
    );
    pad.value.colorSpace = THREE.SRGBColorSpace;
    pad.value.anisotropy = 4;
  }
  const cover = { value: 0 };
  const finish = new THREE.MeshLambertMaterial({
    transparent: true, depthWrite: false, fog: false
  });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), finish);
  top.name = "leather-writing-slope";
  top.receiveShadow = true;
  top.renderOrder = -4;
  group.add(top);
  finish.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { wood, pad, ready, dark, cover, dapple: { value: windowLight } });
    shader.vertexShader = "varying vec2 table;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\ntable = position.xy;"
    );
    shader.fragmentShader = `
      uniform sampler2D wood, pad, dapple;
      uniform float ready;
      uniform float dark, cover;
      varying vec2 table;
      float rect(vec2 p, vec2 size, float r) {
        vec2 d = abs(p) - size + r;
        return length(max(d, 0.)) + min(max(d.x,d.y),0.) - r;
      }
      float hair(float d, float w) {
        float fuzz = max(.0003, fwidth(d) * .63);
        return 1. - smoothstep(w-fuzz, w+fuzz, abs(d));
      }
    ` + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      vec2 p = table;
      vec2 size = vec2(1.59, 1.105);
      float D = rect(p, size, .052);
      vec2 texel = vec2(p.y * .22 + p.x * .014, p.x * .27);
      float shade = texture2D(dapple, vec2(.53 + .235 * p.x, .5 + .263 * p.y)).r;
      vec3 walnut = texture2D(wood, texel).rgb * vec3(.42,.41,.43) + vec3(.011,.007,.005);
      walnut *= 1. - .72 * (1. - smoothstep(0.,.066, D));
      vec3 printColor = texture2D(pad, .5 + p * .5 / (size - .013)).rgb;
      vec3 base = vec3(.012,.046,.037);
      float leaf = smoothstep(.036, .38, printColor.r);
      vec3 calf = mix(printColor * vec3(.75,1.08,1.47) + vec3(.003,.009,.012),
        printColor * vec3(1.08,.94,.88), leaf);
      vec3 leather = mix(base, calf, ready * (1. - smoothstep(-.016, -.014, D)));
      leather *= 1. - .56 * hair(D+.011, .0022);
      leather += vec3(.045,.044,.023) * hair(D+.006, .002);
      vec3 baseColor = mix(walnut, leather, 1. - smoothstep(-.002, .002, D));
      float pool = exp(-.4 * dot(p + vec2(.8,-.85), p + vec2(.8,-.85)));
      vec3 sky = mix(vec3(.39,.56,.69), vec3(2.3,1.73,1.17), shade * shade);
      sky *= .79 + .36 * (1. - smoothstep(0.,.55,abs(mod(p.x+.68*p.y+.7,1.5)-.75)));
      vec3 lamp = vec3(.16,.32,.49) + vec3(2.34,1.23,.45) * pool;
      // Tight contact at the binding, softer as the fore edge lifts.
      float edge = rect(p + vec2(.51 * (1.-cover),.015), vec2(.53*(1.+cover),.806), .023);
      float contact = 1. - .85 * exp(-max(0.,edge)*12.);
      diffuseColor.rgb = baseColor * contact * mix(sky, lamp, dark);
      totalEmissiveRadiance = .26 * diffuseColor.rgb;
    `);
  };

  const brass = new THREE.MeshStandardMaterial({ color: 0xe9b868, metalness: .84, roughness: .3 });
  const tools = makeStationery(brass);
  tools.rotation.x = Math.PI / 2;
  const post = tools.getObjectByName("sealed-letter");
  const pen = tools.getObjectByName("lacquer-pen");
  const shadow = tools.getObjectByName("pen-shadow");
  const stamp = tools.getObjectByName("seal-handle");
  post.rotation.y = .35;
  post.scale.setScalar(.86);
  stamp.scale.setScalar(.72);
  group.add(tools);

  const vector = new THREE.Vector3();
  const actions = new Map([[post, "notes"], [stamp, "mark"], [pen, "pen"]]);
  const targets = [];
  const lift = { notes: 0, mark: 0, pen: 0 };
  const fit = { upright: false, letter: .86, top: 1.61, bottom: 1.61, side: 1.72, pen: 1.43, seal: 1.5 };
  for (const [object, action] of actions) {
    object.traverse((part) => {
      if (!part.isMesh || part.material.transparent) return;
      part.userData.desk = action;
      targets.push(part);
    });
  }

  return {
    group,
    prepare,
    // Use the stationary reading aperture. A nearly square window leaves
    // room above and below the book instead of beside the boards. Keep
    // the seal, nib and envelope addressable even with the toolbar shown.
    frame(width, height, top, bottom, spread) {
      const px = Math.min((bottom - top) / 1.59, width * (width < 760 ? .95 : .9) / spread);
      const mid = (top + bottom) * .5;
      const head = (mid - 72) / px - .8;
      const foot = (height - 84 - mid) / px - .8;
      const gutter = width * .5 / px - spread * .5;
      fit.upright = height > 585 && head > .24 && foot > .25 && gutter < .46;
      fit.upright ||= width < 520 && width / height < .81;
      fit.letter = fit.upright ? THREE.MathUtils.clamp(head * 1.13, .46, .86)
        : THREE.MathUtils.clamp(.46 + gutter * .8, .51, .86);
      fit.top = THREE.MathUtils.clamp(.84 + head * .44, .97, 1.76);
      fit.bottom = THREE.MathUtils.clamp(.94 + foot * .6, 1.13, 1.81);
      fit.side = THREE.MathUtils.clamp(spread * .5 + gutter * .6, 1.32, 1.72);
      fit.seal = THREE.MathUtils.clamp(spread * .5 + gutter * .48, 1.26, 1.48);
      fit.pen = THREE.MathUtils.clamp(spread * .5 + gutter * .52, 1.22, 1.42);
    },
    pick(raycaster, rig) {
      if (!rig || !group.visible || !tools.visible) return null;
      const hit = raycaster.intersectObjects(targets, false)[0];
      if (!hit) return null;
      const book = raycaster.intersectObjects([rig.frontCover, rig.backCover, ...rig.pageGestureSurfaces], false)[0];
      return book && book.distance < hit.distance ? null : hit.object.userData.desk;
    },
    set(rig, amount, timber, night, hover, delta) {
      if (!rig || amount < .08) {
        group.visible = false;
        return;
      }
      const t = THREE.MathUtils.smoothstep(amount, .08, .97);
      group.visible = true;
      group.quaternion.copy(rig.root.quaternion);
      const scale = rig.root.scale.x;
      const topZ = rig.base.depth * .5 * rig.data.structure.bulk + .034;
      group.position.copy(rig.root.position).add(vector.set(
        -(rig.base.width * rig.trimScale + rig.gutterWidth) * .5, 0, -topZ - (1 - t) * .65
      ).multiplyScalar(scale).applyQuaternion(group.quaternion));
      group.scale.setScalar(scale * rig.trimScale);
      finish.opacity = t;
      wood.value = timber;
      prepare();
      dark.value = Number(night);
      cover.value = THREE.MathUtils.smoothstep(-rig.frontPivot.rotation.y, 1.54, 3.05);
      const slide = (1 - t) * 3.5;
      tools.visible = t > .25;
      const portrait = fit.upright;
      const column = portrait ? .53 : fit.side;
      let moving = false;
      for (const [, action] of actions) {
        const end = action === hover ? 1 : 0;
        const next = THREE.MathUtils.damp(lift[action], end, 20, delta);
        lift[action] = Math.abs(next - end) < .004 ? end : next;
        if (lift[action] !== end) moving = true;
      }
      post.scale.setScalar(fit.letter);
      post.position.set(-column - slide, lift.notes * .05, portrait ? -fit.top : -.43);
      post.rotation.y = .35 + lift.notes * .06;
      stamp.position.set(portrait ? .49 + slide : -fit.seal - slide, lift.mark * .06, portrait ? -fit.top + .04 : .34);
      stamp.rotation.z = lift.mark * -.12;
      pen.rotation.y = shadow.rotation.y = portrait ? -.15 : 1.56 + (fit.pen - 1.18) * .77;
      shadow.position.set((portrait ? -.16 : fit.pen) + slide, .002, portrait ? fit.bottom : .1);
      pen.position.copy(shadow.position);
      pen.position.y = .044 + lift.pen * .036;
      pen.rotation.z = -Math.PI / 2 + lift.pen * .06;
      return moving;
    }
  };
}
