// Builds the whole tester inside one element. Pictures are read in the browser and never sent anywhere.
import { FACES, buildModel, checkSize, dropSlot } from './mapping.js';
import { createRenderer } from './renderer.js';
import english from './strings.js';

const MEGABYTE = 1024 * 1024;
const MAX_MEGABYTES = 10;
const MAX_PITCH = 35;
const START = { yaw: -28, pitch: 12 };
const VIEW_PITCH = 6;
const WORD_SPACE = 3; // pixels to keep on each side of a word in the row under the model
// The site's --skin-1 to --skin-6 decide the colors; these are the same values, in case they're missing.
const SKIN_COLORS = ['#ffe6d0', '#f5bf95', '#d8945b', '#ae663e', '#78422e', '#482a24'];
const FIRST_SKIN = 1;

const ICONS = {
  shirt: '<path d="M8 3 2 6l1 6 3-1v10h12V11l3 1 1-6-6-3a4 4 0 0 1-8 0Z"/>',
  pants: '<path d="M5 2h14l2 20h-7L12 9l-2 13H3zM5 6h14"/>',
  upload: '<path d="M12 15V3m-5.5 5.5L12 3l5.5 5.5M3 15v4q0 2 2 2h14q2 0 2-2v-4"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M7.5 10V7a4.5 4.5 0 1 1 9 0v3M12 15v2"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
  close: '<path d="m6 6 12 12m0-12L6 18"/>',
  reset: '<path d="M3 4v6h6M3.8 10a8.5 8.5 0 1 1 1.1 7"/>',
  sparks: '<path d="M9 4Q8 12 2 13q6 1 7 8 1-7 7-8-6-1-7-9Zm9-2q-.5 4-4 5 3.5.5 4 5 .5-4.5 4-5-3.5-1-4-5Z"/>',
  good: '<circle cx="12" cy="12" r="9.5"/><path d="m7.5 12 3 3 6-6"/>',
  warn: '<path d="M10.4 4a1.8 1.8 0 0 1 3.2 0l8 14a1.8 1.8 0 0 1-1.6 2.7H4A1.8 1.8 0 0 1 2.4 18zM12 10v3m0 4v.1"/>',
  bad: '<circle cx="12" cy="12" r="9.5"/><path d="m9 9 6 6m0-6-6 6"/>',
  info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6m0-10v.1"/>',
  empty: '<path d="M5 3h3m8 0h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-8 0H5a2 2 0 0 1-2-2v-3M3 8V5a2 2 0 0 1 2-2m4 9h6m-3-3v6"/>',
};

// Drawn behind the model, on the same scale: both fit themselves to the height of the stage.
const SCENERY = `
  <g class="tester-ground">
    <ellipse cx="190" cy="304" rx="112" ry="22"/>
    <path d="M109 280c-74 11-81 43 10 51m-11-11 13 11-15 7m165-58c74 11 81 43-10 51m11-11-13 11 15 7"/>
  </g>
  <path class="tester-star" d="M46 57q3 17 18 20-15 4-18 21-4-17-19-21 15-3 19-20Z"/>
  <path class="tester-star is-pink" d="M335 183q3 16 16 18-13 2-16 18-3-16-16-18 13-2 16-18Z"/>
  <path class="tester-doodle" d="m73 69 7-14m-19 147-14 10m20 1-5 13M292 67l9-19m2 29 19-10"/>`;

let instances = 0;

// el('button', { class: 'x', onclick: fn }, child, 'text')
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, '');
    else if (value !== false && value != null) node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

// Only ever given the fixed drawings above.
function drawing(viewBox, className, shapes) {
  const holder = document.createElement('template');
  holder.innerHTML = `<svg class="${className}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${shapes}</svg>`;
  return holder.content.firstChild;
}
const icon = (name) => drawing('0 0 24 24', `tester-icon is-${name}`, ICONS[name]);

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

function decode(blob) {
  if (window.createImageBitmap) return createImageBitmap(blob);
  // Older browsers: go through a data URL, which stays in the page.
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.readAsDataURL(blob);
  });
}

// -> say('key', { w: 585 }): the sentence in the page's language, or in English when it has none.
export function speaker(strings) {
  return (key, values = {}) => (strings?.[key] || english[key])
    .replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);
}

// The row under the model tightens in steps when its words are too long for it:
// 0 as designed, 1 Reset shows only its icon, 2 smaller type and gaps as well.
// fitsAt(step) tries a step out and says whether everything fits.
export const pickStep = (fitsAt) => [0, 1].find((step) => fitsAt(step)) ?? 2;

// Does every word have at least `space` pixels on each side of it? words: [{ text, button }] widths.
export const wordsFit = (words, space) => words.every(({ text, button }) => text + 2 * space <= button);

// options.strings is optional: a table like strings.js in another language.
export function mountTester(rootElement, options) {
  const say = speaker(options.strings);
  const VIEWS = [
    { label: say('front'), fullLabel: say('frontLabel'), yaw: 0 },
    { label: say('back'), fullLabel: say('backLabel'), yaw: 180 },
    { label: say('left'), fullLabel: say('leftLabel'), yaw: -90 },
    { label: say('right'), fullLabel: say('rightLabel'), yaw: 90 },
  ];
  // Whole sentences for each slot: other languages can't just drop the word into one.
  const SLOTS = [
    {
      id: 'shirt', label: say('shirt'), sample: say('sampleShirt'), drop: say('dropShirt'),
      inputLabel: say('shirtInputLabel'), chooseLabel: say('chooseShirtLabel'), removeLabel: say('removeShirtLabel'),
    },
    {
      id: 'pants', label: say('pants'), sample: say('samplePants'), drop: say('dropPants'),
      inputLabel: say('pantsInputLabel'), chooseLabel: say('choosePantsLabel'), removeLabel: say('removePantsLabel'),
    },
  ];
  const skinNames = [say('ivory'), say('peach'), say('honey'), say('caramel'), say('chestnut'), say('espresso')];

  const uid = `tester-${++instances}`;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const touch = window.matchMedia('(pointer: coarse)'); // nothing to drag from on a phone
  const slots = {};
  const styles = getComputedStyle(rootElement);
  const skins = SKIN_COLORS.map((color, i) => {
    const own = styles.getPropertyValue(`--skin-${i + 1}`).trim();
    return { name: skinNames[i], color: /^#[0-9a-f]{6}$/i.test(own) ? own : color };
  });
  let skin = skins[FIRST_SKIN].color;
  let labeled = null; // the labeled template, worn while both slots are empty
  let model = null;
  let renderer = null;

  // ---------- page ----------

  const canvas = el('canvas', { class: 'tester-canvas', 'aria-hidden': 'true' });
  const notice = el('p', { class: 'tester-notice', role: 'status', hidden: true });
  const dropText = el('span');
  const turntable = el('div', {
    class: 'tester-turntable', tabindex: '0', role: 'group',
    'aria-label': say('previewLabel'),
  }, drawing('0 0 380 334', 'tester-scenery', SCENERY), canvas, notice);

  const viewButtons = VIEWS.map((v) => el('button', {
    type: 'button', class: 'tester-view', 'aria-pressed': 'false',
    'aria-label': v.fullLabel, onclick: () => turnTo(v.yaw, VIEW_PITCH),
  }, v.label));
  const resetFace = [icon('reset'), say('reset')];
  const resetButton = el('button', {
    type: 'button', class: 'tester-reset', 'aria-label': say('resetLabel'),
    onclick: () => turnTo(START.yaw, START.pitch),
  }, ...resetFace);
  const views = el('div', { class: 'tester-views', role: 'group', 'aria-label': say('anglesLabel') }, ...viewButtons);
  const controls = el('div', { class: 'tester-controls' }, views, resetButton);
  const stage = el('div', { class: 'tester-stage' },
    el('div', { class: 'tester-marks', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'), el('i')),
    turntable,
    controls,
    el('div', { class: 'tester-drop', 'aria-hidden': 'true' }, dropText));

  const sampleButton = el('button', { type: 'button', class: 'tester-sample', onclick: trySample }, icon('sparks'), say('trySample'));
  const sampleError = el('p', { class: 'tester-sample-error', role: 'status' });

  const skinInputs = skins.map((s, i) => {
    const input = el('input', {
      type: 'radio', name: `${uid}-skin`, value: s.color, checked: i === FIRST_SKIN, 'aria-label': s.name,
      onchange: () => { skin = s.color; dress(); },
    });
    const dot = el('span', { class: `tester-swatch${i > 2 ? ' is-deep' : ''}` }, icon('check'));
    dot.style.backgroundColor = s.color;
    return el('label', { class: 'tester-skin', title: s.name }, input, dot);
  });

  rootElement.replaceChildren(
    el('div', { class: 'tester-card' },
      el('div', { class: 'tester-preview' },
        stage,
        el('p', { class: 'tester-privacy' }, icon('lock'),
          el('span', {}, say('privacy')))),
      el('div', { class: 'tester-panel' },
        ...SLOTS.map(buildSlot),
        el('div', { class: 'tester-skins', role: 'radiogroup', 'aria-labelledby': `${uid}-skins` },
          el('h2', { class: 'tester-title', id: `${uid}-skins` }, say('skinTone')),
          el('div', { class: 'tester-swatches' }, ...skinInputs)))));

  // ---------- the row under the model ----------

  function wordWidth(button) {
    const range = document.createRange();
    range.selectNodeContents(button);
    return range.getBoundingClientRect().width;
  }

  function setStep(step) {
    controls.classList.toggle('is-tight', step > 0);
    controls.classList.toggle('is-tighter', step > 1);
    resetButton.replaceChildren(...(step ? resetFace.slice(0, 1) : resetFace));
    resetButton.setAttribute('aria-label', step ? say('reset') : say('resetLabel'));
    if (step) resetButton.title = say('reset');
    else resetButton.removeAttribute('title');
  }

  function fitControls() {
    if (!controls.clientWidth) return; // not on screen, nothing to measure
    setStep(pickStep((step) => {
      setStep(step);
      return [controls, views].every((box) => box.scrollWidth <= box.clientWidth)
        && wordsFit(viewButtons.map((b) => ({ text: wordWidth(b), button: b.clientWidth })), WORD_SPACE);
    }));
  }
  fitControls(); // now, so the first paint is already right
  new ResizeObserver(fitControls).observe(stage); // runs before the paint too
  // A browser's own page translation swaps the words later on.
  new MutationObserver(fitControls).observe(views, { childList: true, characterData: true, subtree: true });

  function buildSlot({ id, label, drop, inputLabel, chooseLabel, removeLabel }) {
    const input = el('input', {
      type: 'file', accept: 'image/png,image/jpeg', hidden: true, 'aria-label': inputLabel,
      onchange: () => {
        const [file] = input.files;
        input.value = ''; // so picking the same file again still counts
        if (file) wear(id, claim(id), file, file.name);
      },
    });
    const fileName = el('span', { class: 'tester-file' });
    const choose = el('button', {
      type: 'button', class: 'tester-choose', 'aria-label': chooseLabel,
      onclick: () => input.click(),
    }, icon('upload'), say('chooseFile'));
    const remove = el('button', {
      type: 'button', class: 'tester-remove', 'aria-label': removeLabel,
      onclick: () => {
        claim(id);
        Object.assign(slots[id], { sheet: null, name: '', notes: [], loading: false });
        renderSlot(id);
        dress();
        choose.focus();
      },
    }, icon('close'));
    const notes = el('ul', { class: 'tester-notes', role: 'status' });
    const row = el('section', { class: 'tester-slot', 'aria-label': label },
      el('div', { class: 'tester-slot-head' },
        el('h2', { class: 'tester-title' }, icon(id), label),
        ...(id === 'shirt' ? [sampleButton] : [])),
      ...(id === 'shirt' ? [sampleError] : []),
      el('div', { class: 'tester-file-row' }, choose, fileName, remove),
      notes, input);
    slots[id] = { drop, sheet: null, name: '', notes: [], turn: 0, loading: false, row, fileName, remove, notesList: notes };
    return row;
  }

  function renderSlot(id) {
    const slot = slots[id];
    slot.row.classList.toggle('is-filled', Boolean(slot.name));
    slot.fileName.textContent = slot.name || say('noFile');
    slot.fileName.title = slot.name;
    slot.remove.hidden = !slot.name;
    const notes = slot.name ? slot.notes
      : [['empty', touch.matches ? say('emptyHintTouch') : say('emptyHint')]];
    slot.notesList.replaceChildren(...notes.map(([kind, text]) =>
      el('li', { class: `tester-note is-${kind}` }, icon(kind), el('span', {}, text))));
  }

  // ---------- pictures ----------

  // Whoever claimed a slot last wins, so a slow picture can't replace a newer one.
  const claim = (id) => ++slots[id].turn;

  async function wear(id, turn, blob, name) {
    const slot = slots[id];
    slot.loading = true;
    const result = await inspect(blob);
    if (slot.turn !== turn) return;
    Object.assign(slot, { name, ...result, loading: false });
    renderSlot(id);
    dress();
  }

  // -> { sheet, notes }; sheet is null when the picture can't be worn.
  async function inspect(blob) {
    const refuse = (text) => ({ sheet: null, notes: [['bad', text]] });
    if (blob.size > MAX_MEGABYTES * MEGABYTE) {
      const size = (blob.size / MEGABYTE).toFixed(1).replace('.', say('decimalMark'));
      return refuse(say('tooBig', { size, limit: MAX_MEGABYTES }));
    }
    let image;
    try {
      image = await decode(blob);
    } catch {
      return refuse(say('cannotOpen'));
    }
    if (!(await ready)) {
      image.close?.();
      return refuse(say('cannotCheck'));
    }
    const { width, height } = image;
    const [w, h] = model.size;
    const fit = checkSize(width, height, model.size);
    if (fit === 'wrong') {
      image.close?.();
      return refuse(say('wrongSize', { width, height, w, h }));
    }
    const sheet = toSheet(image);
    image.close?.();
    return {
      sheet,
      notes: [
        fit === 'exact'
          ? ['good', say('rightSize', { w, h })]
          : ['warn', say('resizeFirst', { width, height, w, h })],
        ['info', hasSeeThrough(sheet)
          ? say('seeThrough')
          : say('noSeeThrough')],
      ],
    };
  }

  const clothedFaces = () => model.parts.filter((p) => p.region).flatMap((p) => FACES.map((f) => p.faces[f].rect));

  // Copy a picture onto a template-sized canvas, one block at a time so that
  // shrinking a bigger picture can't mix colors from outside a block into it.
  function toSheet(image) {
    const sheet = document.createElement('canvas');
    [sheet.width, sheet.height] = model.size;
    const ctx = sheet.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    const sx = image.width / sheet.width, sy = image.height / sheet.height;
    for (const [x, y, w, h] of clothedFaces()) {
      ctx.clearRect(x, y, w, h); // arms and legs share blocks, so some come up twice
      ctx.drawImage(image, x * sx, y * sy, w * sx, h * sy, x, y, w, h);
    }
    return sheet;
  }

  function hasSeeThrough(sheet) {
    const { data } = sheet.getContext('2d').getImageData(0, 0, sheet.width, sheet.height);
    return clothedFaces().some(([x, y, w, h]) => {
      for (let row = y; row < y + h; row++) {
        for (let i = (row * sheet.width + x) * 4 + 3, end = i + w * 4; i < end; i += 4) {
          if (data[i] < 255) return true;
        }
      }
      return false;
    });
  }

  function dress() {
    const { shirt, pants } = slots;
    const empty = !shirt.sheet && !pants.sheet;
    renderer?.setLook({
      shirt: empty ? labeled : shirt.sheet,
      pants: empty ? labeled : pants.sheet,
      skin,
    });
  }

  async function trySample() {
    sampleError.textContent = '';
    sampleButton.disabled = true;
    const turns = SLOTS.map((s) => claim(s.id));
    try {
      const blobs = await Promise.all([options.sampleShirtUrl, options.samplePantsUrl].map(fetchBlob));
      await Promise.all(SLOTS.map((s, i) => wear(s.id, turns[i], blobs[i], s.sample)));
    } catch {
      sampleError.textContent = say('sampleFailed');
    }
    sampleButton.disabled = false;
  }

  async function fetchBlob(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return response.blob();
  }

  // ---------- turning ----------

  const view = { ...START };
  let target = null; // where a button or key press is heading
  let spin = 0;      // degrees per ms left over after a flick
  let ticking = 0;
  let lastTime = 0;

  function show() {
    renderer?.setView(view.yaw, view.pitch);
    turntable.classList.toggle('is-below', view.pitch < -2); // no floor to see from under it
    const goal = target || view;
    VIEWS.forEach((v, i) => {
      const off = Math.abs((((goal.yaw - v.yaw) % 360) + 540) % 360 - 180);
      viewButtons[i].setAttribute('aria-pressed', String(off < 0.5 && !spin));
    });
  }

  function tick(now) {
    const dt = Math.min(now - lastTime, 50);
    lastTime = now;
    if (target) {
      const step = 1 - Math.exp(-dt / 70);
      view.yaw += (target.yaw - view.yaw) * step;
      view.pitch += (target.pitch - view.pitch) * step;
      if (Math.abs(target.yaw - view.yaw) + Math.abs(target.pitch - view.pitch) < 0.1) {
        Object.assign(view, target);
        target = null;
      }
    } else if (spin) {
      view.yaw += spin * dt;
      spin *= Math.exp(-dt / 220);
      if (Math.abs(spin) < 0.01) spin = 0;
    }
    show();
    ticking = target || spin ? requestAnimationFrame(tick) : 0;
  }

  function animate() {
    if (ticking) return;
    lastTime = performance.now();
    ticking = requestAnimationFrame(tick);
  }

  function goTo(yaw, pitch) {
    spin = 0;
    target = { yaw, pitch: clamp(pitch, -MAX_PITCH, MAX_PITCH) };
    if (reducedMotion.matches) {
      Object.assign(view, target);
      target = null;
      show();
    } else {
      show();
      animate();
    }
  }

  // Go to a fixed angle by the shorter way round.
  function turnTo(yaw, pitch) {
    const delta = ((((yaw - view.yaw) % 360) + 540) % 360) - 180;
    goTo(view.yaw + delta, pitch);
  }

  turntable.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const move = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, -15], ArrowDown: [0, 15] }[event.key];
    if (!move) return;
    event.preventDefault();
    const from = target || view;
    goTo(from.yaw + move[0], from.pitch + move[1]);
  });

  let drag = null;
  turntable.addEventListener('pointerdown', (event) => {
    if (drag || event.button !== 0) return;
    turntable.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, speed: 0 };
    target = null;
    spin = 0;
    turntable.classList.add('is-dragging');
  });
  turntable.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    const dx = (event.clientX - drag.x) * 0.55;
    const dy = (event.clientY - drag.y) * 0.4;
    const dt = Math.max(event.timeStamp - drag.time, 1);
    drag.speed = drag.speed * 0.6 + (dx / dt) * 0.4;
    Object.assign(drag, { x: event.clientX, y: event.clientY, time: event.timeStamp });
    view.yaw += dx;
    view.pitch = clamp(view.pitch + dy, -MAX_PITCH, MAX_PITCH);
    show();
  });
  const release = (event) => {
    if (drag?.id !== event.pointerId) return;
    const flicked = event.type === 'pointerup' && event.timeStamp - drag.time < 60 && !reducedMotion.matches;
    spin = flicked && Math.abs(drag.speed) > 0.08 ? clamp(drag.speed, -1.2, 1.2) : 0;
    drag = null;
    turntable.classList.remove('is-dragging');
    if (spin) animate();
  };
  turntable.addEventListener('pointerup', release);
  turntable.addEventListener('pointercancel', release);

  // ---------- dropping files ----------

  const hasFiles = (event) => Boolean(event.dataTransfer?.types.includes('Files'));
  // A slot counts as filled when it holds a picture we can show, or is still reading one.
  const isFilled = (id) => Boolean(slots[id].sheet || slots[id].loading);
  // -> the slot a drop at this spot would go into, or null when it's outside the tool's drop areas.
  function slotAt(place) {
    const row = SLOTS.find((s) => slots[s.id].row.contains(place))?.id;
    if (!row && !stage.contains(place)) return null;
    return dropSlot({ shirt: isFilled('shirt'), pants: isFilled('pants') }, row);
  }
  function markDrop(id, onStage) {
    stage.classList.toggle('is-dropping', Boolean(id && onStage));
    if (id) dropText.textContent = slots[id].drop;
    for (const s of SLOTS) slots[s.id].row.classList.toggle('is-dropping', s.id === id);
  }
  // A near miss would make the browser open the picture and leave the page, so catch those too.
  window.addEventListener('dragover', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    const id = slotAt(event.target);
    event.dataTransfer.dropEffect = id ? 'copy' : 'none';
    markDrop(id, stage.contains(event.target));
  });
  window.addEventListener('dragleave', (event) => { if (!event.relatedTarget) markDrop(null); });
  window.addEventListener('drop', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    markDrop(null);
    const [file] = event.dataTransfer.files;
    const id = slotAt(event.target);
    if (file && id) wear(id, claim(id), file, file.name);
  });

  // ---------- start ----------

  function tell(text) {
    notice.textContent = text;
    notice.hidden = false;
    canvas.hidden = true;
    turntable.classList.add('is-off');
  }

  const renderSlots = () => SLOTS.forEach((s) => renderSlot(s.id));
  renderSlots();
  touch.addEventListener?.('change', renderSlots);

  // Resolves to true once the template map is loaded; pictures wait for it.
  const ready = (async () => {
    try {
      const response = await fetch(options.regionsUrl);
      if (!response.ok) throw new Error(`${options.regionsUrl}: ${response.status}`);
      model = buildModel(await response.json());
    } catch {
      tell(say('previewFailed'));
      return false;
    }
    try {
      renderer = createRenderer(canvas, model);
    } catch {
      renderer = null;
    }
    if (!renderer) tell(say('no3d'));
    show();
    dress();
    return true;
  })();

  (async () => {
    try {
      const [image, ok] = await Promise.all([fetchBlob(options.labeledShirtUrl).then(decode), ready]);
      if (ok) {
        labeled = toSheet(image);
        dress();
      }
    } catch {
      // Without the labels the model just stands there in plain skin.
    }
  })();
}
