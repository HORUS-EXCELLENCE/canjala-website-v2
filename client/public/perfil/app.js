import { SIZE, fitScale, constrain, zoomAt } from './crop.js';

const $ = id => document.getElementById(id);
const canvas = $('preview'), ctx = canvas.getContext('2d');
const input = $('photo-input'), choose = $('choose-photo'), tools = $('adjustments');
const download = $('download'), zoom = $('zoom'), status = $('status'), error = $('error');
const pointers = new Map();
let frame, example, photo, ownPhoto = false, state = { x: 0, y: 0, zoom: 1, turns: 0 };
let loadId = 0, renderId = 0, exportTimer, resultURL, loading = false;

function imageFromURL(url) {
  return new Promise((resolve, reject) => { const image = new Image(); image.onload = async () => { try { await image.decode(); resolve(image); } catch (err) { reject(err); } }; image.onerror = reject; image.src = url; });
}
function clearResult() {
  download.classList.add('disabled'); download.setAttribute('aria-disabled', 'true'); download.removeAttribute('href');
  $('download-help').hidden = true; $('open-result').removeAttribute('href');
  if (resultURL) URL.revokeObjectURL(resultURL);
  resultURL = undefined;
}
function release(image) { image?.close?.(); }
function showError(message) { error.textContent = message; error.hidden = false; }
function setEnabled() {
  choose.disabled = !frame || loading;
  tools.disabled = !ownPhoto || loading;
  canvas.classList.toggle('editable', ownPhoto && !loading);
  choose.lastChild.textContent = loading ? ' A abrir fotografia…' : ownPhoto ? ' Trocar fotografia' : ' Adicionar fotografia';
}
function render() {
  const id = ++renderId;
  clearTimeout(exportTimer); clearResult();
  ctx.clearRect(0, 0, SIZE, SIZE);
  const visible = ownPhoto ? photo : example;
  ctx.save(); ctx.beginPath(); ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2); ctx.clip();
  if (visible) {
    const current = ownPhoto ? state : { x: 0, y: 0, zoom: 1, turns: 0 };
    const scale = fitScale(visible.width, visible.height, current.turns) * current.zoom;
    ctx.translate(SIZE / 2 + current.x, SIZE / 2 + current.y);
    ctx.rotate(current.turns * Math.PI / 2);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(visible, -visible.width * scale / 2, -visible.height * scale / 2, visible.width * scale, visible.height * scale);
  } else { ctx.fillStyle = '#c1ded1'; ctx.fillRect(0, 0, SIZE, SIZE); }
  ctx.restore();
  if (frame) ctx.drawImage(frame, 0, 0, SIZE, SIZE);
  zoom.value = state.zoom.toFixed(2); $('zoom-value').value = Math.round(state.zoom * 100) + '%';
  if (ownPhoto && !loading) exportTimer = setTimeout(() => {
    try { canvas.toBlob(blob => {
      if (id !== renderId) return;
      if (!blob) { showError('Não foi possível preparar o PNG. Tenta uma fotografia mais pequena.'); return; }
      resultURL = URL.createObjectURL(blob); download.href = resultURL;
      $('open-result').href = resultURL;
      download.classList.remove('disabled'); download.setAttribute('aria-disabled', 'false');
    }, 'image/png'); } catch { showError('Não foi possível preparar a fotografia. Volta a escolher a imagem.'); }
  }, 120);
}
function adjust(next) {
  if (!ownPhoto || loading) return;
  state = constrain(next, photo.width, photo.height); render();
}
async function readPhoto(file) {
  if (!file) return;
  const id = ++loadId;
  if (!/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name) && !/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) {
    showError('Escolhe uma fotografia JPG, PNG ou WebP.'); return;
  }
  if (file.size > 20 * 1024 * 1024) { showError('Esta fotografia tem mais de 20 MB. Escolhe uma versão mais leve.'); return; }
  loading = true; error.hidden = true; status.textContent = 'A abrir a tua fotografia…';
  setEnabled(); render();
  let decoded, localURL;
  try {
    try { decoded = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch { localURL = URL.createObjectURL(file); decoded = await imageFromURL(localURL); }
    if (id !== loadId) { release(decoded); return; }
    if (decoded.width * decoded.height > 64000000 || Math.max(decoded.width, decoded.height) > 16384) throw new Error('dimensions');
    release(photo); photo = decoded; ownPhoto = true;
    state = { x: 0, y: 0, zoom: 1, turns: 0 }; pointers.clear();
    $('example-label').hidden = true;
    $('gesture-help').textContent = 'Arrasta para enquadrar. Usa dois dedos ou o controlo de zoom.';
    canvas.setAttribute('aria-label', 'A tua fotografia com a moldura Canjala. Usa as setas para mover e mais ou menos para ajustar o zoom.');
    if (window.matchMedia('(max-width: 700px)').matches) $('editor').scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    status.textContent = Math.min(decoded.width, decoded.height) < 540 ? 'Fotografia adicionada. Uma imagem maior dará mais nitidez.' : 'Ajusta a fotografia e descarrega quando estiver como queres.';
  } catch (err) {
    release(decoded);
    if (id === loadId) {
      showError(err.message === 'dimensions' ? 'Esta imagem é demasiado grande. Escolhe uma versão com menor resolução.' : /hei[cf]/i.test(file.name + file.type) ? 'O teu navegador não abriu o formato HEIC. Exporta a fotografia como JPG ou PNG e volta a escolher.' : 'Não foi possível abrir esta fotografia. Escolhe outra imagem JPG, PNG ou WebP.');
      status.textContent = ownPhoto ? 'A fotografia anterior foi mantida.' : '';
    }
  } finally {
    if (localURL) URL.revokeObjectURL(localURL);
    if (id === loadId) { loading = false; setEnabled(); render(); }
  }
}
choose.addEventListener('click', () => input.click());
input.addEventListener('change', () => { readPhoto(input.files[0]); input.value = ''; });
zoom.addEventListener('input', () => adjust(zoomAt(state, Number(zoom.value), { x: 0, y: 0 })));
$('zoom-in').addEventListener('click', () => adjust(zoomAt(state, Math.min(4, state.zoom + .1), { x: 0, y: 0 })));
$('zoom-out').addEventListener('click', () => adjust(zoomAt(state, Math.max(1, state.zoom - .1), { x: 0, y: 0 })));
$('rotate').addEventListener('click', () => adjust({ x: 0, y: 0, zoom: state.zoom, turns: (state.turns + 1) % 4 }));
$('reset').addEventListener('click', () => adjust({ x: 0, y: 0, zoom: 1, turns: 0 }));
$('remove').addEventListener('click', () => {
  ++loadId; loading = false; ownPhoto = false; release(photo); photo = undefined; pointers.clear();
  state = { x: 0, y: 0, zoom: 1, turns: 0 }; error.hidden = true;
  $('example-label').hidden = false; $('gesture-help').textContent = 'Adiciona a tua fotografia para ajustar o enquadramento.';
  canvas.setAttribute('aria-label', 'Fotografia de exemplo com a moldura Canjala');
  status.textContent = 'Fotografia removida. Podes escolher outra.'; setEnabled(); render(); choose.focus();
});
function point(event) { const r = canvas.getBoundingClientRect(); return { x: (event.clientX - r.left) * SIZE / r.width - SIZE / 2, y: (event.clientY - r.top) * SIZE / r.height - SIZE / 2 }; }
function metrics() {
  const p = [...pointers.values()];
  return p.length < 2 ? { mid: p[0], distance: 0 } : { mid: { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 }, distance: Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) };
}
canvas.addEventListener('pointerdown', event => {
  if (!ownPhoto || loading || (event.pointerType === 'mouse' && event.button !== 0) || pointers.size >= 2) return;
  event.preventDefault(); canvas.focus({ preventScroll: true }); canvas.setPointerCapture(event.pointerId); pointers.set(event.pointerId, point(event)); canvas.classList.add('dragging');
});
canvas.addEventListener('pointermove', event => {
  if (!pointers.has(event.pointerId)) return;
  const before = metrics(); pointers.set(event.pointerId, point(event)); const after = metrics();
  if (pointers.size === 2 && before.distance > 0) {
    const z = Math.max(1, Math.min(4, state.zoom * after.distance / before.distance));
    adjust(zoomAt(state, z, before.mid, after.mid));
  } else adjust({ ...state, x: state.x + after.mid.x - before.mid.x, y: state.y + after.mid.y - before.mid.y });
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, event => { pointers.delete(event.pointerId); if (!pointers.size) canvas.classList.remove('dragging'); });
canvas.addEventListener('keydown', event => {
  if (!ownPhoto || loading) return;
  const step = event.shiftKey ? 40 : 10;
  const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  if (moves[event.key]) { event.preventDefault(); const [x, y] = moves[event.key]; adjust({ ...state, x: state.x + x, y: state.y + y }); }
  if (['+', '=', '-'].includes(event.key)) { event.preventDefault(); adjust(zoomAt(state, Math.max(1, Math.min(4, state.zoom + (event.key === '-' ? -.1 : .1))), { x: 0, y: 0 })); }
});
const zone = $('drop-zone');
zone.addEventListener('dragover', event => { event.preventDefault(); zone.classList.add('drag-over'); });
zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
zone.addEventListener('drop', event => { event.preventDefault(); zone.classList.remove('drag-over'); if (frame && !loading) readPhoto(event.dataTransfer.files[0]); });
download.addEventListener('click', event => {
  if (!resultURL || loading || !ownPhoto) { event.preventDefault(); status.textContent = ownPhoto ? 'A preparar o PNG. Tenta novamente dentro de um instante.' : 'Adiciona primeiro a tua fotografia.'; return; }
  $('download-help').hidden = false; status.textContent = 'Download iniciado. A tua fotografia não foi enviada para nenhum servidor.';
});
$('retry').addEventListener('click', () => location.reload());
window.addEventListener('pagehide', () => { if (resultURL) URL.revokeObjectURL(resultURL); });
window.addEventListener('pageshow', event => { if (event.persisted && frame) render(); });
window.addEventListener('resize', () => { if (frame) render(); });
try {
  frame = await imageFromURL('assets/moldura-02.png');
  if (frame.width !== SIZE || frame.height !== SIZE) throw new Error('frame-size');
  try { example = await imageFromURL('assets/exemplo.jpg'); } catch { /* Photo chooser works even if the optional example fails. */ }
  setEnabled(); render(); status.textContent = 'Escolhe a tua fotografia para começar.';
} catch { showError('Não foi possível carregar a moldura. Recarrega a página para tentar novamente.'); $('retry').hidden = false; status.textContent = ''; }
