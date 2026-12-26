// The few materials every model shares. Colour, roughness and glow come from the vertices, so one material draws them all.
import { BufferAttribute, Color, MeshPhysicalMaterial, MeshStandardMaterial, type BufferGeometry, type MeshPhysicalMaterialParameters, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import { PLAYER_COLORS } from '../colors.ts';
import { ATLAS } from './layout.ts';

export const KINDS = ['paint', 'gloss', 'glass', 'water', 'enamel', 'wood'] as const;
export type MaterialKind = (typeof KINDS)[number];

const LOOKS: Record<MaterialKind, MeshPhysicalMaterialParameters> = {
  paint: { vertexColors: true },
  gloss: { vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.08 },
  enamel: { vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.1 },
  water: { vertexColors: true, clearcoat: 0.6, clearcoatRoughness: 0.35 },
  glass: { vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false, side: 2, clearcoat: 1 },
  wood: { roughness: 0.6 },
};

/** Gives a plain shape what these materials read from the vertices: one colour, and how rough it is. */
export function dyed<T extends BufferGeometry>(geometry: T, color: string, rough = 0.4): T {
  const { r, g, b } = new Color(color);
  const fill = (name: string, values: number[]) => {
    // Dyed again: the same buffer, or the old one would stay on the graphics card.
    if (!geometry.hasAttribute(name)) geometry.setAttribute(name, new BufferAttribute(new Float32Array(geometry.attributes.position!.count * values.length), values.length));
    const attribute = geometry.getAttribute(name) as BufferAttribute;
    for (let i = 0; i < attribute.array.length; i++) attribute.array[i] = values[i % values.length]!;
    attribute.needsUpdate = true;
  };
  fill('color', [r, g, b]);
  fill('tint', [r, g, b]);
  fill('_surface', [rough, 0, 0, 0]);
  return geometry;
}

const n = (value: number) => value.toFixed(6);

/** The face of a plate: enamel, region band with pattern, name, price and icon, all from the distance atlas. */
const FACE = `
  if (vSurface.z > 0.5) {
    vec2 p = vFace - 0.5; // -0.5 to 0.5, +y towards the reader
    vec2 stepX = dFdx(p), stepY = dFdy(p);
    float pixel = max(length(stepX), length(stepY));
    float edge = max(abs(p.x), abs(p.y));

    const float BAND = 0.375;
    const float RIM = 0.457;
    float band = smoothstep(BAND - pixel, BAND + pixel, edge);
    float along = abs(p.x) > abs(p.y) ? p.y : p.x;
    vec2 at = vec2((along + BAND) / (2.0 * BAND) * 0.6875, (vMark.y + clamp((edge - BAND) / (RIM - BAND), 0.02, 0.98)) * ${n(ATLAS.band / ATLAS.size)});
    vec2 grow = vec2(0.6875 / (2.0 * BAND), ${n(ATLAS.band / ATLAS.size)} / (RIM - BAND));
    float pattern = ink(textureGrad(uAtlas, at, stepX * grow, stepY * grow).b, pixel * grow.x * ${n(ATLAS.size)}, 0.0);
    pattern *= step(0.0, vMark.y) * step(abs(along), BAND);

    // The name; it gets a little bolder far away, where thin strokes would fade.
    vec2 cell = vec2(mod(vMark.x, ${n(ATLAS.columns)}), floor(vMark.x / ${n(ATLAS.columns)}));
    const vec2 CELLS = vec2(${n(ATLAS.columns)}, ${n(ATLAS.rows)});
    const vec2 NAME = vec2(0.74, 0.185);
    vec2 q = (p - vec2(0.0, 0.17)) / NAME;
    float texels = pixel / NAME.x / CELLS.x * ${n(ATLAS.size)};
    float name = ink(textureGrad(uAtlas, (cell + 0.5 + clamp(q, -0.49, 0.49)) / CELLS, stepX / NAME / CELLS, stepY / NAME / CELLS).r, texels, clamp((texels - 1.5) * 0.03, 0.0, 0.14)) * within(q);

    // The price, only while there is room to read it.
    const vec2 PRICE = vec2(0.5, 0.125);
    vec2 r = (p - vec2(0.0, 0.318)) / PRICE;
    float fine = pixel / PRICE.x / CELLS.x * ${n(ATLAS.size)};
    float price = ink(textureGrad(uAtlas, (cell + 0.5 + clamp(r, -0.49, 0.49)) / CELLS, stepX / PRICE / CELLS, stepY / PRICE / CELLS).g, fine, 0.0);
    price *= within(r) * (1.0 - smoothstep(4.0, 7.0, fine));

    // The sign on tiles nobody can build on.
    vec2 s = (p - vec2(0.0, -0.1)) / 0.36;
    vec2 box = vec2(mod(vMark.z, ${n(ATLAS.iconColumns)}), floor(vMark.z / ${n(ATLAS.iconColumns)}));
    float icon = ink(textureGrad(uAtlas, (box + 0.5 + clamp(s, -0.49, 0.49)) / ${n(ATLAS.iconColumns)} + vec2(0.0, 0.5), stepX / 0.36 / ${n(ATLAS.iconColumns)}, stepY / 0.36 / ${n(ATLAS.iconColumns)}).b, pixel / 0.36 / ${n(ATLAS.iconColumns)} * ${n(ATLAS.size)}, 0.0);
    icon *= within(s) * step(0.0, vMark.z);

    // Whose land it is: above the name the colour of the owner, and in its corner their sign, for whoever cannot tell the colours apart.
    // A building hides most of that, so around one the whole face has the colour.
    int owner = int(vOwned.x);
    vec3 theirs = owner < 0 ? vec3(0.0) : uPlayers[owner];
    vec3 onTheirs = dot(theirs, vec3(0.2126, 0.7152, 0.0722)) > 0.35 ? uInk : vec3(0.94);
    float field = owner < 0 ? 0.0 : 1.0 - smoothstep(-pixel, pixel, max(abs(p.x) - 0.36 * vOwned.y, abs(p.y + 0.16 * (1.0 - vOwned.z)) - mix(0.2, 0.36, vOwned.z) * vOwned.y));
    vec2 o = p + 0.265;
    float shape = owner == 0 ? length(o) * 1.04 : owner == 1 ? (abs(o.x) + abs(o.y)) * 0.75 : owner == 2 ? max(abs(o.x), abs(o.y)) * 1.15 : max(abs(o.x) * 1.2 - o.y * 0.6, o.y * 1.35);
    float sign = field * (1.0 - smoothstep(-pixel, pixel, shape - 0.07));

    vec3 face = diffuseColor.rgb * (1.0 - 0.1 * smoothstep(0.1, 0.5, length(p)));
    face = mix(face, theirs, field);
    face = mix(face, mix(vTint, onTheirs, field), icon);
    face = mix(face, onTheirs, sign);
    inked = max(max(max(name, price), icon), field);
    face = mix(face, mix(uInk, onTheirs, field), max(name, price));
    diffuseColor.rgb = mix(face, mix(vTint, vec3(0.94), pattern * 0.92), band);
  }
`;

export class Materials {
  /** Light that comes from inside the houses, brighter as the evening goes on. */
  readonly windows = new Color(0, 0, 0);
  /** The light of a lantern. How much of it each one gives is in its tint. */
  readonly lanterns = new Color('#FF5A14').multiplyScalar(2.2);
  // The tile numbers in `mark` are flat varyings: interpolated, 6 / 3 can come out just under 2 and pick the wrong name.
  readonly #made = new Map<string, MeshStandardMaterial>();
  readonly #atlas: Texture;
  readonly #wood: Texture;

  constructor(atlas: Texture, wood: Texture) {
    this.#atlas = atlas;
    this.#wood = wood;
  }

  /** Without clearcoat it is the plain, cheaper material of level Rendah. */
  get(kind: MaterialKind, clearcoat: boolean): MeshStandardMaterial {
    const name = `${kind}-${clearcoat}`;
    let material = this.#made.get(name);
    if (!material) {
      const { clearcoat: coat, clearcoatRoughness, ...look } = LOOKS[kind];
      material = clearcoat && coat ? new MeshPhysicalMaterial({ ...look, clearcoat: coat, clearcoatRoughness: clearcoatRoughness ?? 0 }) : new MeshStandardMaterial(look);
      if (kind === 'wood') material.map = this.#wood;
      else {
        material.onBeforeCompile = (shader) => this.#patch(shader, kind);
        material.customProgramCacheKey = () => name;
      }
      this.#made.set(name, material);
    }
    return material;
  }

  dispose(): void {
    for (const material of this.#made.values()) material.dispose();
    this.#made.clear();
  }

  #patch(shader: WebGLProgramParametersWithUniforms, kind: MaterialKind): void {
    const enamel = kind === 'enamel';
    shader.uniforms.uWindows = { value: this.windows };
    shader.uniforms.uLanterns = { value: this.lanterns };
    if (enamel) {
      shader.uniforms.uAtlas = { value: this.#atlas };
      shader.uniforms.uInk = { value: new Color('#1B2350') };
      shader.uniforms.uPlayers = { value: PLAYER_COLORS.map((color) => new Color(color)) };
    }
    const swap = (source: string, part: string, added: string) => source.replace(`#include <${part}>`, `#include <${part}>\n${added}`);

    shader.vertexShader = `attribute vec4 _surface;\nattribute vec3 tint;\nvarying vec4 vSurface;\nvarying vec3 vTint;\n${enamel ? 'attribute vec3 mark;\nattribute vec3 owned;\nflat varying vec3 vMark;\nflat varying vec3 vOwned;\nvarying vec2 vFace;\n' : ''}${shader.vertexShader}`;
    shader.vertexShader = swap(shader.vertexShader, 'begin_vertex', `vSurface = _surface;\nvTint = tint;\n${enamel ? 'vMark = mark;\nvOwned = owned;\nvFace = uv;' : ''}`);

    let fragment = `uniform vec3 uWindows;\nuniform vec3 uLanterns;\nvarying vec4 vSurface;\nvarying vec3 vTint;\n${
      enamel
        ? `uniform sampler2D uAtlas;\nuniform vec3 uInk;\nuniform vec3 uPlayers[4];\nflat varying vec3 vMark;\nflat varying vec3 vOwned;\nvarying vec2 vFace;
float ink(float distance, float texels, float bold) {
  float soft = clamp(texels * ${n(0.7 / (2 * ATLAS.spread))}, 0.004, 0.42);
  return smoothstep(0.5 - bold - soft, 0.5 - bold + soft, distance);
}
// Beyond its cell a letter that touches the edge, such as the tail of a g, would run on as a line.
float within(vec2 cell) {
  return step(max(abs(cell.x), abs(cell.y)), 0.49);
}\n`
        : ''
    }${shader.fragmentShader}`;
    fragment = swap(fragment, 'color_fragment', `float inked = 0.0;\ndiffuseColor.rgb = mix(diffuseColor.rgb, vTint, vSurface.y);\n${enamel ? FACE : ''}`);
    fragment = swap(fragment, 'roughnessmap_fragment', 'roughnessFactor = vSurface.x;');
    if (enamel) {
      // Glare may not wash out the lettering: printed ink reflects less than the enamel around it.
      fragment = swap(
        fragment,
        'lights_physical_fragment',
        `float shine = vSurface.z > 0.5 ? mix(0.45, 0.06, inked) : 1.0;
#ifdef USE_CLEARCOAT
  // Seen edge-on, clearcoat is a mirror, and at night a black one: along the rim that was a row of black dots.
  material.clearcoat *= shine * smoothstep(0.0, 0.3, dot(clearcoatNormal, normalize(vViewPosition)));
#endif
  material.specularColor *= shine;
  material.specularColorBlended *= shine; // the same again for direct light`,
      );
    } else {
      // The sun may glint on the sea, not bleach it.
      if (kind === 'water') fragment = swap(fragment, 'lights_physical_fragment', 'material.specularColor *= 0.35;\nmaterial.specularColorBlended *= 0.35;\n#ifdef USE_CLEARCOAT\n  material.clearcoat *= 0.35;\n#endif');
      fragment = swap(fragment, 'emissivemap_fragment', 'totalEmissiveRadiance += vSurface.z * uWindows + vSurface.w * uLanterns * vTint;');
    }
    shader.fragmentShader = fragment;
  }
}
