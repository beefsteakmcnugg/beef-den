let connection;

function openLibrary() {
  if (connection) return connection;
  connection = new Promise((resolve, reject) => {
    const request = indexedDB.open('spillway-layout-library', 2);
    request.onupgradeneeded = event => {
      if (event.oldVersion < 1) {
        request.result.createObjectStore('layouts', { keyPath: 'id' });
        request.result.createObjectStore('captures');
      }
      request.result.createObjectStore('artwork');
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        connection = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

async function transaction(stores, mode, operation) {
  const database = await openLibrary();
  return new Promise((resolve, reject) => {
    const write = database.transaction(stores, mode);
    const result = operation(write);
    write.oncomplete = () => resolve(result?.result);
    write.onabort = () => reject(write.error || new Error('Saved layouts are unavailable.'));
  });
}

export async function listLayouts() {
  const entries = await transaction('layouts', 'readonly', read => read.objectStore('layouts').getAll());
  return entries.sort((a, b) => b.savedAt - a.savedAt);
}

export function saveLibraryLayout(name, layout, capture) {
  const id = crypto.randomUUID();
  return transaction(['layouts', 'captures'], 'readwrite', write => {
    write.objectStore('layouts').put({ id, name, layout, hasCapture: Boolean(capture), savedAt: Date.now() });
    if (capture) write.objectStore('captures').put(capture, id);
  });
}

export function readLibraryCapture(id) {
  return transaction('captures', 'readonly', read => read.objectStore('captures').get(id));
}

export function removeLibraryLayout(id) {
  return transaction(['layouts', 'captures'], 'readwrite', write => {
    write.objectStore('layouts').delete(id);
    write.objectStore('captures').delete(id);
  });
}

export function storeArtwork(id, blob) {
  return transaction('artwork', 'readwrite', write => write.objectStore('artwork').put(blob, id));
}

export function readArtwork(id) {
  return transaction('artwork', 'readonly', read => read.objectStore('artwork').get(id));
}

const alignmentReferenceKey = 'current-wall-alignment';

export function readAlignmentReference() {
  return transaction('captures', 'readonly', read => read.objectStore('captures').get(alignmentReferenceKey));
}

export function saveAlignmentReference(reference) {
  return transaction('captures', 'readwrite', write => write.objectStore('captures').put(reference, alignmentReferenceKey));
}
