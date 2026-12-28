import * as THREE from "three";

// The turntable and the cove share a horizontal tangent and exactly the
// same first ring. The window pattern stays on the plaster as we walk
// around the binding. All four plain photo papers bypass the projection.
export function createSweep(softenShadow, wake) {
  const edges = 96;
  const rim = 2.8;
  const bend = 6.6;
  const light = { value: 0 };
  const night = { value: 0 };
  const ready = { value: 0 };
  const windowLight = new THREE.TextureLoader().load(
    new URL("../../assets/sunlight.webp", import.meta.url).href,
    () => { ready.value = 1; wake(); }
  );
  windowLight.wrapS = windowLight.wrapT = THREE.MirroredRepeatWrapping;

  const curve = [new THREE.Vector2(rim, 0), new THREE.Vector2(rim + 0.12, 0)];
  for (let i = 1; i <= 24; i++) {
    const angle = i * Math.PI / 48;
    curve.push(new THREE.Vector2(rim + 0.12 + bend * Math.sin(angle), bend * (1 - Math.cos(angle))));
  }
  curve.push(new THREE.Vector2(rim + 0.12 + bend, 30));
  function surface(name, path, tint, bounce) {
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(path, edges), new THREE.MeshLambertMaterial({
      color: tint, emissive: tint, emissiveIntensity: bounce, side: THREE.BackSide
    }));
    mesh.name = name;
    mesh.receiveShadow = true;
    return mesh;
  }

  const floor = surface("paper-floor", [new THREE.Vector2(0, 0), curve[0]], 0xd8c8aa, 0.46);
  const wall = surface("paper-backdrop", curve, 0xe9dfcb, 0.4);
  const configure = (shader) => {
    softenShadow(shader);
    Object.assign(shader.uniforms, {
      windowLight: { value: windowLight }, gallery: light, lightReady: ready, night,
      paper: { value: floor.material.color }, plaster: { value: wall.material.color }
    });
    shader.vertexShader = "varying vec4 vCove;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nvCove = vec4(position, uv.x);"
    );
    shader.fragmentShader = `
      varying vec4 vCove;
      uniform vec3 paper, plaster;
      uniform sampler2D windowLight;
      uniform float gallery, lightReady, night;
    ` + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      float r = length(vCove.xz);
      float h = vCove.y;
      float cove = smoothstep(3., 9., r);
      diffuseColor.rgb = mix(paper, plaster, cove);
      totalEmissiveRadiance = diffuseColor.rgb * mix(.44, .16, night);
    `).replace("#include <opaque_fragment>", `
      vec2 film = vec2((.55 - vCove.w) * 4. + .51, .35 + .113 * h + .052 * (r - 9.52));
      float sun = texture2D(windowLight, film).r;
      float daylight = mix(.87, sun * sun, cove * lightReady);
      vec3 shade = mix(vec3(.48, .58, .62), vec3(1.6, 1.48, 1.24), daylight);
      float falloff = 1. - smoothstep(2., 10., r);
      vec3 lamplight = vec3(.52, .62, .85) + vec3(2., 1.16, .5) * falloff;
      vec2 distanceToBook = vCove.xz * vec2(.92, 1.58);
      float contact = exp(-dot(distanceToBook, distanceToBook) * 2.4);
      outgoingLight *= mix(vec3(1.), mix(shade, lamplight, night), gallery);
      outgoingLight += gallery * night * (vec3(.035, .064, .085) * (.4 + .7 * daylight)
        + vec3(.18, .074, .023) * falloff);
      outgoingLight *= 1. - .36 * contact;
      #include <opaque_fragment>
    `);
  };
  floor.material.onBeforeCompile = wall.material.onBeforeCompile = configure;

  return {
    floor, wall, windowLight,
    position(x, y, z) {
      floor.position.set(x, y, z);
      wall.position.copy(floor.position);
    },
    look(intensity, dark) {
      light.value = intensity;
      night.value = Number(dark);
    }
  };
}
