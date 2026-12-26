// Draws the block model with plain WebGL. No libraries.
import { FACES, insetUv } from './mapping.js';

const VERTEX = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec2 aUv;
attribute vec2 aLocal;
attribute vec2 aSize;
uniform mat4 uProjection;
uniform mat3 uTurn;
uniform vec3 uOffset;
varying vec3 vNormal;
varying vec2 vUv;
varying vec2 vLocal;
varying vec2 vSize;
void main() {
  vNormal = uTurn * aNormal;
  vUv = aUv;
  vLocal = aLocal;
  vSize = aSize;
  gl_Position = uProjection * vec4(uTurn * aPos + uOffset, 1.0);
}`;

// The light stays with the viewer, so whichever side you turn to is well lit.
// Edges get a thin soft shade; without it arms and torso melt into one slab.
const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vNormal;
varying vec2 vUv;
varying vec2 vLocal;
varying vec2 vSize;
uniform sampler2D uTexture;
uniform vec3 uSkin;
uniform float uMode;
void main() {
  if (uMode > 1.5) {
    float d = length(vLocal * 2.0 - 1.0);
    gl_FragColor = vec4(0.0, 0.0, 0.0, 0.30 * uSkin.r * pow(1.0 - min(d, 1.0), 1.4));
    return;
  }
  vec3 color = uMode > 0.5 ? texture2D(uTexture, vUv).rgb : uSkin;
  float light = 0.62 + 0.42 * max(dot(normalize(vNormal), normalize(vec3(-0.25, 0.35, 0.9))), 0.0);
  vec2 near = min(vLocal, 1.0 - vLocal) * vSize;
  light *= mix(0.84, 1.0, smoothstep(0.0, 0.04, min(near.x, near.y)));
  gl_FragColor = vec4(min(color * light, 1.0), 1.0);
}`;

const STRIDE = 12;
const FIELD_OF_VIEW = 24 * Math.PI / 180;
const CENTER_Y = -0.4; // halfway between the feet (-3) and the top of the head (2.2)

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getShaderInfoLog(shader) || 'Shader failed');
  }
  return shader;
}

function pushQuad(out, positions, normal, uvs, size) {
  const local = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const i of [0, 1, 2, 0, 2, 3]) {
    out.push(...positions[i], ...normal, ...uvs[i], ...local[i], ...size);
  }
}

function buildVertices(model) {
  const data = [];
  const groups = { floor: [0, 0], head: [0, 0], upper: [0, 0], lower: [0, 0] };
  const add = (name, write) => {
    const start = data.length / STRIDE;
    write();
    groups[name] = [start, data.length / STRIDE - start];
  };
  const addParts = (parts) => {
    for (const part of parts) {
      for (const name of FACES) {
        const { corners, rect, normal } = part.faces[name];
        const [a, b, , d] = corners.map((c) => c.pos);
        const length = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        const [u0, v0, u1, v1] = rect ? insetUv(rect, model.size) : [0, 0, 0, 0];
        pushQuad(data, corners.map((c) => c.pos), normal,
          [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [length(a, b), length(a, d)]);
      }
    }
  };
  add('floor', () => pushQuad(data,
    [[-2.3, -3.01, -1.7], [2.3, -3.01, -1.7], [2.3, -3.01, 1.7], [-2.3, -3.01, 1.7]],
    [0, 1, 0], [[0, 0], [0, 0], [0, 0], [0, 0]], [1, 1]));
  add('head', () => addParts(model.parts.filter((p) => !p.region)));
  add('upper', () => addParts(model.parts.filter((p) => p.layers.includes('shirt'))));
  add('lower', () => addParts(model.parts.filter((p) => p.region && !p.layers.includes('shirt'))));
  return { data: new Float32Array(data), groups };
}

// Skin first, then each layer of clothing, one face at a time so nothing spills between blocks.
function paintSheet(canvas, parts, outfit, skin) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const part of parts) {
    for (const name of FACES) {
      const [x, y, w, h] = part.faces[name].rect;
      ctx.fillStyle = skin;
      ctx.fillRect(x, y, w, h);
      for (const layer of part.layers) {
        if (outfit[layer]) ctx.drawImage(outfit[layer], x, y, w, h, x, y, w, h);
      }
    }
  }
}

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// Returns null when WebGL is not available.
export function createRenderer(canvas, model) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false });
  if (!gl) return null;

  const { data, groups } = buildVertices(model);
  const makeSheet = () => {
    const c = document.createElement('canvas');
    [c.width, c.height] = model.size;
    return c;
  };
  const sheets = {
    upper: { canvas: makeSheet(), parts: model.parts.filter((p) => p.layers.includes('shirt')) },
    lower: { canvas: makeSheet(), parts: model.parts.filter((p) => p.region && !p.layers.includes('shirt')) },
  };
  let uniforms = {};
  let view = { yaw: 0, pitch: 0 };
  let look = { shirt: null, pants: null, skin: '#cccccc' };
  let frame = 0;

  function setup() {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(program) || 'Program failed');
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    let offset = 0;
    for (const [name, count] of [['aPos', 3], ['aNormal', 3], ['aUv', 2], ['aLocal', 2], ['aSize', 2]]) {
      const at = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, count, gl.FLOAT, false, STRIDE * 4, offset * 4);
      offset += count;
    }
    uniforms = {};
    for (const name of ['uProjection', 'uTurn', 'uOffset', 'uTexture', 'uSkin', 'uMode']) {
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    gl.uniform1i(uniforms.uTexture, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    for (const sheet of Object.values(sheets)) {
      sheet.texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
    upload();
  }

  function upload() {
    for (const sheet of Object.values(sheets)) {
      paintSheet(sheet.canvas, sheet.parts, look, look.skin);
      gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet.canvas);
    }
  }

  function draw() {
    frame = 0;
    if (gl.isContextLost()) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const aspect = width / height;
    const f = 1 / Math.tan(FIELD_OF_VIEW / 2);
    // Far enough back that the whole body fits at any angle, in tall and wide boxes.
    const distance = Math.max(2.9 * f, 2.3 * f / aspect) + 1.1;
    const near = 1, far = distance + 10;
    gl.uniformMatrix4fv(uniforms.uProjection, false, [
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) / (near - far), -1,
      0, 0, (2 * far * near) / (near - far), 0,
    ]);

    // Turn around the upright axis first, then tip towards the viewer (column-major).
    const cy = Math.cos(view.yaw * Math.PI / 180), sy = Math.sin(view.yaw * Math.PI / 180);
    const cp = Math.cos(view.pitch * Math.PI / 180), sp = Math.sin(view.pitch * Math.PI / 180);
    gl.uniformMatrix3fv(uniforms.uTurn, false, [
      cy, sp * sy, -cp * sy,
      0, cp, sp,
      sy, -sp * cy, cp * cy,
    ]);
    gl.uniform3f(uniforms.uOffset, 0, -CENTER_Y * cp - 0.12, -CENTER_Y * sp - distance);

    // Soft shadow on the ground, fading out when you look from below.
    const shadow = Math.max(0, Math.min(1, (view.pitch + 2) / 10));
    if (shadow > 0) {
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.uniform1f(uniforms.uMode, 2);
      gl.uniform3f(uniforms.uSkin, shadow, 0, 0);
      gl.drawArrays(gl.TRIANGLES, ...groups.floor);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    gl.uniform1f(uniforms.uMode, 0);
    gl.uniform3fv(uniforms.uSkin, hexToRgb(look.skin));
    gl.drawArrays(gl.TRIANGLES, ...groups.head);
    gl.uniform1f(uniforms.uMode, 1);
    for (const name of ['upper', 'lower']) {
      gl.bindTexture(gl.TEXTURE_2D, sheets[name].texture);
      gl.drawArrays(gl.TRIANGLES, ...groups[name]);
    }
  }

  const redraw = () => { if (!frame) frame = requestAnimationFrame(draw); };

  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { setup(); redraw(); });
  new ResizeObserver(redraw).observe(canvas);
  setup();
  redraw();

  return {
    // shirt / pants: canvases the size of the template, or null. skin: '#rrggbb'.
    setLook(next) {
      look = { ...look, ...next };
      if (!gl.isContextLost()) upload();
      redraw();
    },
    setView(yaw, pitch) {
      view = { yaw, pitch };
      redraw();
    },
  };
}
