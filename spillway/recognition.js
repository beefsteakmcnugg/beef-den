const workers = new Map();
const unavailable = new Set();
const pending = new Map();
let warmed = false;
let nextId = 0;

function stopRecognition(kind) {
  unavailable.add(kind);
  workers.get(kind)?.terminate();
  workers.delete(kind);
  for (const request of pending.values()) {
    if (request.kind === kind) request.finish(null);
  }
}

function workerFor(kind) {
  if (unavailable.has(kind) || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return null;
  if (workers.has(kind)) return workers.get(kind);
  try {
    const worker = new Worker(new URL('./vision-worker.js', import.meta.url));
    worker.onmessage = ({ data }) => {
      if (data.error && !data.id) return stopRecognition(kind);
      pending.get(data.id)?.finish(data.result || null);
    };
    worker.onerror = () => stopRecognition(kind);
    workers.set(kind, worker);
    return worker;
  } catch {
    stopRecognition(kind);
    return null;
  }
}

export function warmRecognition() {
  const worker = workerFor('room');
  if (!worker || warmed) return;
  warmed = true;
  worker.postMessage({ id: 0 });
}

function recognize(image, milliseconds, point) {
  const kind = point ? 'item' : 'room';
  const worker = workerFor(kind);
  if (!worker) return Promise.resolve(null);
  return new Promise(resolve => {
    const id = ++nextId;
    const timer = setTimeout(() => pending.get(id)?.finish(null), milliseconds);
    pending.set(id, {
      kind,
      finish(result) {
        clearTimeout(timer);
        pending.delete(id);
        resolve(result);
      },
    });
    worker.postMessage({ id, image, point });
  });
}

export function recognizeRoom(image, milliseconds = 5000) {
  return recognize(image, milliseconds);
}

export function recognizeItem(image, point) {
  return recognize(image, 12000, point);
}
