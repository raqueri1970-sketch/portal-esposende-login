import {lerTRCT} from './core.mjs';

const pdfPackage = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
const pdfBase = pdfPackage + 'build/';
const ocrBase = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/';
let library;
let ocrLibrary;

function pdfLibrary() {
  library ||= import(pdfBase + 'pdf.min.mjs').then(pdf => {
    pdf.GlobalWorkerOptions.workerSrc = pdfBase + 'pdf.worker.min.mjs';
    return pdf;
  }).catch(error => { library = undefined; throw error; });
  return library;
}

function tesseract() {
  ocrLibrary ||= new Promise((resolve, reject) => {
    if (window.Tesseract) return resolve(window.Tesseract);
    const script = document.createElement('script');
    script.src = ocrBase + 'tesseract.min.js';
    script.onload = () => resolve(window.Tesseract);
    script.onerror = () => { script.remove(); reject(new Error('Biblioteca de OCR indisponível.')); };
    document.head.append(script);
  }).catch(error => { ocrLibrary = undefined; throw error; });
  return ocrLibrary;
}

async function ocrPage(page, worker) {
  const scale = 2.8;
  const viewport = page.getViewport({scale});
  if (viewport.width * viewport.height > 12_000_000) throw new Error('Página grande demais para OCR.');
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  try {
    await page.render({canvasContext:canvas.getContext('2d'), viewport}).promise;
    const {data} = await worker.recognize(canvas);
    return data.words.map(({text,bbox}) => ({
      text, x:bbox.x0 / scale, y:(canvas.height - bbox.y1) / scale, w:(bbox.x1 - bbox.x0) / scale, h:(bbox.y1 - bbox.y0) / scale
    }));
  } finally {
    canvas.width = canvas.height = 0;
  }
}
export async function lerArquivoPDF(file, progress = () => {}) {
  if (file.size > 30 * 1024 * 1024) throw new Error('O limite é de 30 MB por arquivo.');
  const pdfjs = await pdfLibrary();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), x => x.toString(16).padStart(2,'0')).join('');
  const loading = pdfjs.getDocument({data:bytes, isEvalSupported:false, enableXfa:false, standardFontDataUrl:pdfPackage + 'standard_fonts/'});
  let worker;
  try {
    const pdf = await loading.promise;
    if (pdf.numPages > 100) throw new Error('O limite é de 100 páginas por arquivo.');
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      let items = content.items.filter(x => x.str).map(x => ({text:x.str, x:x.transform[4], y:x.transform[5], w:x.width, h:x.height}));
      const ocr = items.map(x => x.text).join(' ').replace(/\s/g, '').length < 85;
      if (ocr) {
        progress(number, pdf.numPages, true);
        const ocrLib = await tesseract();
        worker ||= await ocrLib.createWorker('por', 1, {
          workerPath:ocrBase + 'worker.min.js',
          corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/',
          langPath:'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int/'
        });
        items = await ocrPage(page, worker);
      } else progress(number, pdf.numPages, false);
      pages.push({number, items, ocr});
      page.cleanup();
    }
    const docs = lerTRCT(pages);
    if (!docs.length) throw new Error('Nenhum TRCT reconhecido. Confira se o arquivo contém o termo completo.');
    return {hash, docs:docs.map(doc => ({...doc, file:file.name}))};
  } finally {
    await Promise.allSettled([worker?.terminate(), loading.destroy()]);
  }
}
