// Pure geometry: which rectangle of the template goes on which face of the model.
// No DOM, no WebGL. All pixel numbers come from regions.json.
//
// Axes: +x is the character's LEFT (the viewer's right when seen from the front),
// +y is up, +z is where the character is facing. One unit is 64 template pixels.

export const FACES = ['front', 'back', 'right', 'left', 'top', 'bottom'];

// For each face, the box corner that each image corner lands on, in image order:
// top-left, top-right, bottom-right, bottom-left. -1 picks the box minimum, 1 the maximum.
const CORNERS = {
  right:  [[-1, 1, -1], [-1, 1, 1], [-1, -1, 1], [-1, -1, -1]],
  front:  [[-1, 1, 1], [1, 1, 1], [1, -1, 1], [-1, -1, 1]],
  left:   [[1, 1, 1], [1, 1, -1], [1, -1, -1], [1, -1, 1]],
  back:   [[1, 1, -1], [-1, 1, -1], [-1, -1, -1], [1, -1, -1]],
  top:    [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]],
  bottom: [[-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1]],
};

const NORMALS = {
  right: [-1, 0, 0], front: [0, 0, 1], left: [1, 0, 0],
  back: [0, 0, -1], top: [0, 1, 0], bottom: [0, -1, 0],
};

// layers: what is painted on the part, bottom layer first.
const PARTS = [
  { id: 'head',      region: null,         layers: [],                 min: [-0.6, 1, -0.6],  max: [0.6, 2.2, 0.6] },
  { id: 'torso',     region: 'torso',      layers: ['pants', 'shirt'], min: [-1, -1, -0.5],   max: [1, 1, 0.5] },
  { id: 'right_arm', region: 'right_limb', layers: ['shirt'],          min: [-2, -1, -0.5],   max: [-1, 1, 0.5] },
  { id: 'left_arm',  region: 'left_limb',  layers: ['shirt'],          min: [1, -1, -0.5],    max: [2, 1, 0.5] },
  { id: 'right_leg', region: 'right_limb', layers: ['pants'],          min: [-1, -3, -0.5],   max: [0, -1, 0.5] },
  { id: 'left_leg',  region: 'left_limb',  layers: ['pants'],          min: [0, -3, -0.5],    max: [1, -1, 0.5] },
];

export function buildModel(regions) {
  const parts = PARTS.map((spec) => {
    const faces = {};
    for (const face of FACES) {
      const rect = spec.region ? [...regions.parts[spec.region][face]] : null;
      const px = rect && [
        [rect[0], rect[1]],
        [rect[0] + rect[2], rect[1]],
        [rect[0] + rect[2], rect[1] + rect[3]],
        [rect[0], rect[1] + rect[3]],
      ];
      faces[face] = {
        rect,
        normal: NORMALS[face],
        corners: CORNERS[face].map((signs, i) => ({
          pos: signs.map((s, axis) => (s < 0 ? spec.min[axis] : spec.max[axis])),
          px: px ? px[i] : null,
        })),
      };
    }
    return { ...spec, faces };
  });
  return { size: [...regions.size], parts };
}

// [u0, v0, u1, v1] for a rectangle, pulled in half a pixel so neighbours never leak in.
export function insetUv([x, y, w, h], [width, height]) {
  return [(x + 0.5) / width, (y + 0.5) / height, (x + w - 0.5) / width, (y + h - 0.5) / height];
}

// 'exact'  : the size Roblox wants
// 'scaled' : another size with the same shape (allowing for rounding to whole pixels)
// 'wrong'  : a different shape
export function checkSize(width, height, [wantW, wantH]) {
  if (width === wantW && height === wantH) return 'exact';
  const ideal = (height * wantW) / wantH;
  const off = Math.abs(width - ideal);
  return off <= 1.1 && off / ideal <= 0.005 ? 'scaled' : 'wrong';
}

// Which slot a dropped picture goes into. filled: { shirt, pants } booleans.
// row: the slot row it was dropped on, or null for the stage.
export function dropSlot(filled, row = null) {
  if (row) return row;
  return filled.shirt && !filled.pants ? 'pants' : 'shirt';
}
