// Every word the tester shows or reads out, in English. STRINGS.md says where each one appears.
// A translation is another file like this one (strings.es.js), passed to mountTester as `strings`.
// Pieces in {braces} are filled in by the tool.
export default {
  // Turning the model
  previewLabel: '3D preview. Drag it or use the arrow keys to turn it.',
  anglesLabel: 'View angle',
  front: 'Front',
  back: 'Back',
  left: 'Left',
  right: 'Right',
  frontLabel: 'Front view',
  backLabel: 'Back view',
  leftLabel: 'Left view',
  rightLabel: 'Right view',
  reset: 'Reset',
  resetLabel: 'Reset view',
  privacy: 'Your image stays on your device. Nothing is uploaded.',

  // The two slots
  shirt: 'Shirt',
  pants: 'Pants',
  chooseFile: 'Choose file',
  chooseShirtLabel: 'Choose file for shirt',
  choosePantsLabel: 'Choose file for pants',
  shirtInputLabel: 'Shirt image',
  pantsInputLabel: 'Pants image',
  removeShirtLabel: 'Remove shirt',
  removePantsLabel: 'Remove pants',
  noFile: 'No file chosen',
  emptyHint: 'Drag a PNG here or choose a file.',
  emptyHintTouch: 'Choose a PNG to start.',
  dropShirt: 'Drop to wear as shirt',
  dropPants: 'Drop to wear as pants',

  // The sample
  trySample: 'Try a sample',
  sampleShirt: 'Sample shirt',
  samplePants: 'Sample pants',
  sampleFailed: 'The sample didn’t load. Check your connection and try again.',

  // What the check found
  rightSize: 'Right size: {w} × {h}',
  resizeFirst: 'Your image is {width} × {height}. Resize it to exactly {w} × {h} before you upload.',
  wrongSize: 'Your image is {width} × {height}. Classic clothing has to be {w} × {h}.',
  seeThrough: 'Some parts are see-through. What’s under them will show.',
  noSeeThrough: 'No see-through parts.',
  tooBig: 'This file is {size} MB. The limit here is {limit} MB.',
  decimalMark: '.',
  cannotOpen: 'We can’t open this file. Save your design as a PNG and try again.',
  cannotCheck: 'The preview didn’t load, so we can’t check this. Reload the page and try again.',

  // Skin tone
  skinTone: 'Skin tone',
  ivory: 'Ivory',
  peach: 'Peach',
  honey: 'Honey',
  caramel: 'Caramel',
  chestnut: 'Chestnut',
  espresso: 'Espresso',

  // In place of the model, when it can't be drawn
  previewFailed: 'The preview didn’t load. Check your connection and reload the page.',
  no3d: 'Your browser can’t show 3D here. You can still check your image’s size.',
};
