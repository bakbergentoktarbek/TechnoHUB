// Photo management is deliberately separate from the customer storefront.
(() => {
  'use strict';
  const product = document.getElementById('mediaProduct');
  const fileInput = document.getElementById('mediaFile');
  const status = document.getElementById('mediaStatus');
  const save = document.getElementById('saveImage');
  const download = document.getElementById('downloadImage');
  const view = document.getElementById('viewProduct');
  const original = document.getElementById('mediaOriginal');
  const result = document.getElementById('mediaResult');
  let processed = null;
  let originalUrl = null;
  let resultUrl = null;
  let busy = false;

  function message(text, error = false) { status.textContent = text; status.classList.toggle('error', error); }
  function setBusy(value) {
    busy = value;
    product.disabled = value;
    fileInput.disabled = value;
    save.disabled = value || !processed;
    document.querySelector('.media-previews').setAttribute('aria-busy', String(value));
  }
  async function check(response) {
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Суретті өңдеу орындалмады. Қайталап көріңіз.');
    }
    return response;
  }
  function clearResult() {
    processed = null;
    save.disabled = true;
    download.hidden = true;
    view.hidden = true;
    result.hidden = true;
    document.getElementById('resultPlaceholder').hidden = false;
    if (resultUrl) { URL.revokeObjectURL(resultUrl); resultUrl = null; }
  }
  fileInput.addEventListener('change', async () => {
    if (busy) return;
    const file = fileInput.files[0];
    if (!file) return;
    clearResult();
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
      message('JPEG, PNG немесе WebP таңдаңыз. Ең үлкен көлемі — 12 MB.', true); return;
    }
    if (originalUrl) URL.revokeObjectURL(originalUrl);
    originalUrl = URL.createObjectURL(file);
    original.src = originalUrl;
    original.hidden = false;
    document.getElementById('originalPlaceholder').hidden = true;
    message('Фон алынып тасталуда… Алғашқы өңдеу ұзағырақ болуы мүмкін.');
    setBusy(true);
    try {
      const response = await check(await fetch('/api/remove-background', {method:'POST', headers:{'Content-Type':file.type}, body:file}));
      processed = await response.blob();
      resultUrl = URL.createObjectURL(processed);
      result.src = resultUrl;
      result.hidden = false;
      document.getElementById('resultPlaceholder').hidden = true;
      download.href = resultUrl;
      download.hidden = false;
      message('Дайын. Тауардың шеттерін тексеріп, нәтижені сақтаңыз.');
    } catch (error) { message(error.message, true); }
    finally { setBusy(false); }
  });
  product.addEventListener('change', () => { view.hidden = true; });
  save.addEventListener('click', async () => {
    if (busy || !processed) return;
    setBusy(true);
    message('Сурет сақталуда…');
    try {
      await check(await fetch(`/api/products/${encodeURIComponent(product.value)}/image`, {method:'POST', headers:{'Content-Type':'image/png'}, body:processed}));
      view.href = `index.html#product/${product.value}`;
      view.hidden = false;
      message('Сурет сақталды. Дүкендегі бетті жаңартыңыз.');
    } catch (error) { message(error.message, true); }
    finally { setBusy(false); }
  });
  fetch('/api/products').then(check).then(response => response.json()).then(items => {
    items.forEach(item => { const option = document.createElement('option'); option.value = item.id; option.textContent = item.name; product.appendChild(option); });
    setBusy(false);
    message('Фото таңдаңыз. Фон автоматты түрде алынады.');
  }).catch(() => message('Фото басқаруын python media_server.py арқылы іске қосып, http://127.0.0.1:8001/media.html мекенжайын ашыңыз.', true));
})();
