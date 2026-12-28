import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { makeStationery } from "./stationery.js";
import { SHADE_POSITION } from "./lamp.js";

// The mural is a single baked lighting plate behind the real joinery. Its
// position is in shelf space, so the framing follows the camera in flight.
export function createStudy(stage, timber, wake) {
  const material = new THREE.MeshBasicMaterial({
    color: 0x183733, fog: false, transparent: true, depthWrite: false
  });
  const mural = new THREE.Mesh(new THREE.PlaneGeometry(), material);
  mural.name = "study-wall";
  mural.renderOrder = -5;
  stage.add(mural);
  const wash = new THREE.Color(1, 1, 1);
  const night = { value: 0 };
  const dye = { value: 0 };
  const wallSize = new THREE.Vector2();
  const shade = new THREE.Vector2();
  const cloth = new THREE.Color();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { night, dye, cloth: { value: cloth }, wallSize: { value: wallSize }, shade: { value: shade } });
    shader.fragmentShader = `
      uniform float night, dye;
      uniform vec2 wallSize, shade;
      uniform vec3 cloth;
    ` + shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      #ifdef USE_MAP
        vec3 wall = diffuseColor.rgb;
        float luma = dot(wall, vec3(.2126, .7152, .0722));
        wall = mix(wall, (0.14 + 2.4 * luma) * cloth, dye);
        vec2 p = (vMapUv - .5) * wallSize - shade;
        float beam = length(vec2(p.x + .37 * p.y, .47 * p.y));
        float pool = 1. - smoothstep(.09, .92, p.y);
        vec3 moonlight = vec3(.015, .025, .046) + wall * vec3(.11, .23, .35);
        vec3 lamp = vec3(.63, .29, .082) * exp(-beam * 1.5) * pool * (.63 + 3.5 * luma)
          + vec3(.075, .13, .053) * exp(-dot(p, p) * 2.8);
        diffuseColor.rgb = mix(wall + vec3(.028, .032, .035), moonlight + lamp, night)
          * mix(.4, 1., smoothstep(.04, .31, vMapUv.y));
      #endif
    `);
  };
  const plate = new THREE.TextureLoader().load(new URL("../../assets/study.webp", import.meta.url).href, () => {
    material.map = plate;
    material.color.copy(wash);
    material.needsUpdate = true;
    wake();
  });
  // Extra coverage above and below the cabinet. Keep the photographed
  // portion exactly registered when still and extend the edge texels on
  // the way out, so a retreating wall can never show as a floating card.
  plate.center.set(0.5, 0.5);
  plate.repeat.set(1.6, 2.4);
  plate.colorSpace = THREE.SRGBColorSpace;
  const brass = new THREE.MeshStandardMaterial({ color: 0xecbd72, metalness: 0.82, roughness: 0.31 });
  let desk;
  // Carry the window divisions onto the timber in shelf coordinates. No
  // extra lights, projectors, or full-screen compositing passes.
  timber.onBeforeCompile = (shader) => {
    shader.uniforms.night = night;
    shader.vertexShader = "varying vec3 timberPoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\ntimberPoint = position;"
    );
    shader.fragmentShader = "varying vec3 timberPoint; uniform float night;\n" +
      shader.fragmentShader.replace("#include <opaque_fragment>", `
        float t = timberPoint.x + 0.78 * timberPoint.z;
        float windowLight = smoothstep(-.95, .55, t) * (1. - night);
        float shade = 1. - smoothstep(.02, .21, abs(mod(t + .08, 1.32) - .66));
        float stripe = (.88 - .54 * shade) * windowLight;
        outgoingLight *= vec3(.54, .5, .48) + stripe * vec3(1.15, .94, .7);
        #include <opaque_fragment>
      `);
  };
  const recess = new THREE.MeshBasicMaterial({ color: 0x102823, fog: false });
  function moulding(name, y, z, height, depth, finish) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(17.1, height, depth, 2, Math.min(0.007, height / 3)), finish);
    mesh.name = name;
    mesh.position.set(0, y, z);
    stage.add(mesh);
    return mesh;
  }
  moulding("cabinet", -1.98, 0.67, 4.58, 0.16, recess);
  const brassRail = moulding("brass-fillet", 0.386, 0.899, 0.014, 0.014, brass);
  const bead = moulding("brass-bead", 0.288, 0.923, 0.009, 0.01, brass);
  const cove = moulding("back-bead", 0.541, -0.91, 0.015, 0.02, brass);

  return {
    resize(camera, w, h, shelfZ, decorate) {
      const depth = -1.16;
      const aspect = w / h;
      const view = 2 * (shelfZ - depth) * Math.tan(camera.fov * Math.PI / 360);
      const height = view * Math.max(0.92, aspect * 0.62);
      mural.scale.set(height * 1.78 * plate.repeat.x, height * plate.repeat.y, 1);
      mural.position.set(aspect < 1 ? -0.34 * height : 0, 0.23 + height * 0.5, depth);
      wallSize.set(height * 1.78, height);
      shade.set(SHADE_POSITION[0] - mural.position.x, SHADE_POSITION[1] - mural.position.y);
      if (decorate && !desk) {
        desk = makeStationery(brass);
        stage.add(desk);
      }
      if (desk) {
        desk.visible = decorate;
        const worldWidth = 2 * shelfZ * Math.tan(camera.fov * Math.PI / 360) * aspect;
        desk.position.set(-worldWidth * 0.26, 0.47, -0.06);
        desk.scale.setScalar(Math.min(1.06, worldWidth * 0.15));
      }
    },
    travel(amount) {
      material.opacity = 1 - THREE.MathUtils.smootherstep(amount, 0.04, 0.82);
      mural.visible = material.opacity > 0.001;
      // Distant wall parallax is slower than the books in the foreground.
      mural.position.y = 0.23 + wallSize.y * 0.5 - stage.position.y * 0.78;
    },
    set(light, style) {
      night.value = light === "night" ? 1 : 0;
      wash.set(light === "morning" ? 0xd9fafa : light === "golden" ? 0xffba81 : 0xffffff);
      wash.multiplyScalar(light === "morning" ? 1.9 : light === "golden" ? 1.45 : 1);
      if (material.map) material.color.copy(wash);
      brassRail.visible = bead.visible = cove.visible = !style.frameless && !style.plain;
    },
    tint(color, follow) {
      cloth.copy(color);
      dye.value = follow ? 0.68 : 0;
    }
  };
}
