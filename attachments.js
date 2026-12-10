// Preparazione degli allegati delle prenotazioni (foto e PDF dei biglietti).
// Le foto vengono ridotte per occupare poco spazio ma restare ben leggibili (codici QR compresi).
// I PDF vengono anche trasformati in immagini, una per pagina: così si aprono a schermo intero
// dentro l'app, anche senza internet.

const MAX_SIDE = 2000;       // lato lungo massimo delle foto, in pixel
const PDF_WIDTH = 1600;      // larghezza delle pagine ricavate dai PDF, in pixel
const PDF_MAX_PAGES = 10;
export const MAX_FILE_MB = 15;

function canvasToJpeg(canvas, quality = 0.85) {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Immagine non valida'))), 'image/jpeg', quality));
}

async function loadBitmap(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* sotto il metodo classico */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Questa immagine non si riesce ad aprire')); };
    img.src = url;
  });
}

export async function compressImage(file) {
  const bmp = await loadBitmap(file);
  const w = bmp.width, h = bmp.height;
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  if (bmp.close) bmp.close();
  const out = await canvasToJpeg(canvas);
  // Se la foto era già piccola, teniamo l'originale
  return out.size < file.size || file.type !== 'image/jpeg' ? out : file;
}

let pdfjsPromise = null;
function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('./vendor/pdfjs/pdf.min.js').then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
      return lib;
    }).catch((e) => { pdfjsPromise = null; throw e; });
  }
  return pdfjsPromise;
}

export async function pdfToPages(file) {
  let lib;
  try { lib = await loadPdfJs(); } catch {
    throw new Error('Per leggere un PDF la prima volta serve internet. Riprova quando sei connesso.');
  }
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  const n = Math.min(doc.numPages, PDF_MAX_PAGES);
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: PDF_WIDTH / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    pages.push(await canvasToJpeg(canvas, 0.88));
    page.cleanup();
  }
  await doc.destroy();
  return { pages, totalPages: doc.numPages };
}

// Prepara un file scelto dall'utente: { name, mime, blob, pages }
export async function prepareAttachment(file) {
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`Il file è troppo grande (massimo ${MAX_FILE_MB} MB).`);
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (isPdf) {
    const { pages, totalPages } = await pdfToPages(file);
    if (!pages.length) throw new Error('Il PDF sembra vuoto.');
    return { name: file.name || 'documento.pdf', mime: 'application/pdf', blob: file, pages, totalPages };
  }
  if (!file.type.startsWith('image/')) throw new Error('Si possono allegare solo foto o PDF.');
  const blob = await compressImage(file);
  return { name: file.name || 'foto.jpg', mime: blob.type || 'image/jpeg', blob, pages: [] };
}

// ---------- Per il backup: file <-> testo ----------
export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
export function dataUrlToBlob(url) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(String(url || ''));
  if (!m) return null;
  const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] || 'application/octet-stream' });
}
