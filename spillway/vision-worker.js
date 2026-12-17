const models = new Map();

function load(interactive) {
  if (!models.has(interactive)) models.set(interactive, import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/vision_bundle.mjs').then(async ({ FilesetResolver, ImageSegmenter, InteractiveSegmenter }) => {
    const files = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm');
    const Model = interactive ? InteractiveSegmenter : ImageSegmenter;
    return Model.createFromOptions(files, {
      baseOptions: { modelAssetPath: new URL(interactive ? 'vision/magic-touch.tflite' : 'vision/deeplab-v3.tflite', self.location).href, delegate: 'CPU' },
      ...(interactive ? {} : { runningMode: 'IMAGE' }),
      outputCategoryMask: true,
      outputConfidenceMasks: false,
      canvas: new OffscreenCanvas(1, 1),
    });
  }));
  return models.get(interactive);
}

self.onmessage = async ({ data }) => {
  try {
    const interactive = Boolean(data.point);
    const model = await load(interactive);
    if (!data.image) return;
    const bitmap = await createImageBitmap(data.image);
    try {
      const report = result => {
        const mask = result.categoryMask;
        if (!mask) {
          self.postMessage({ id: data.id, result: null });
          return;
        }
        const source = mask.getAsUint8Array();
        const pixels = interactive ? Uint8Array.from(source, value => value === 0 ? 1 : 0) : source.slice();
        const labels = interactive ? ['background', 'object'] : model.getLabels();
        self.postMessage({ id: data.id, result: { width: mask.width, height: mask.height, labels, pixels } }, [pixels.buffer]);
      };
      if (interactive) model.segment(bitmap, { keypoint: { x: data.point[0], y: data.point[1] } }, report);
      else model.segment(bitmap, report);
    } finally {
      bitmap.close();
    }
  } catch (error) {
    self.postMessage({ id: data.id, error: error.message });
  }
};
