/* Shared, non-blocking feedback for the shop and both local demo dashboards. */
(() => {
  'use strict';
  if (window.TechnoHubNotify) return;
  const states = {
    success: { title: 'Сәтті орындалды', path: 'm6 12 4 4 8-8' },
    error: { title: 'Әрекет орындалмады', path: 'm8 8 8 8m0-8-8 8' },
    warning: { title: 'Назар аударыңыз', path: 'M12 7v6m0 4h.01' },
    info: { title: 'Хабарлама', path: 'M12 11v6m0-10h.01' }
  };
  function show(message, type = 'success', containerId = 'toastContainer', options = {}) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const state = states[type] || states.info;
    container.classList.add('toast-stack');
    // Bound the overlay even if a browser briefly retains an older stylesheet.
    container.style.maxWidth = 'min(420px, calc(100vw - 32px))';
    container.style.width = 'min(420px, calc(100vw - 32px))';
    container.removeAttribute('role');
    container.removeAttribute('aria-live');
    container.setAttribute('aria-label', 'Хабарламалар');
    const trigger = document.activeElement;
    const card = document.createElement('div');
    card.className = `toast toast-${states[type] ? type : 'info'}`;
    card.style.maxWidth = '100%';
    card.style.boxSizing = 'border-box';
    const icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${state.path}"/></svg>`;
    const body = document.createElement('div');
    body.className = 'toast-body';
    body.style.minWidth = '0';
    body.setAttribute('role', type === 'error' ? 'alert' : 'status');
    body.setAttribute('aria-atomic', 'true');
    const title = document.createElement('strong');
    title.className = 'toast-title'; title.textContent = state.title;
    const text = document.createElement('p');
    text.className = 'toast-message'; text.textContent = message;
    text.style.overflowWrap = 'anywhere';
    body.append(title, text);
    if (options.product) {
      card.classList.add('toast-product');
      icon.className = 'toast-product-image';
      const photo = document.createElement('img');
      photo.src = options.product.image; photo.alt = '';
      photo.width = 72; photo.height = 72;
      photo.style.maxWidth = '100%'; photo.style.maxHeight = '100%';
      const check = document.createElement('span');
      check.className = 'toast-product-check';
      check.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 12 4 4 8-8"/></svg>';
      icon.replaceChildren(photo, check);
      title.classList.add('toast-kicker'); title.textContent = 'СЕБЕТКЕ ҚОСЫЛДЫ';
      text.classList.add('toast-product-name'); text.textContent = options.product.name;
      const link = document.createElement('a');
      link.className = 'toast-cart-link'; link.href = '#cart'; link.textContent = 'Себетті ашу →';
      link.addEventListener('click', event => { event.preventDefault(); dismiss(); options.onAction?.(); });
      body.appendChild(link);
    }
    const close = document.createElement('button');
    close.type = 'button'; close.className = 'toast-close';
    close.setAttribute('aria-label', 'Хабарламаны жабу');
    close.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="m7 7 10 10m0-10L7 17"/></svg>';
    card.append(icon, body, close);
    const duration = options.duration ?? Math.min(12000, Math.max(type === 'error' ? 8000 : 5000, String(message).length * 45));
    const progress = options.product ? document.createElement('span') : null;
    if (progress) { progress.className = 'toast-progress'; progress.setAttribute('aria-hidden', 'true'); card.appendChild(progress); }
    let timer, remaining = duration, started = 0;
    function paintProgress(running) {
      if (!progress) return;
      progress.style.transition = 'none';
      progress.style.transform = `scaleX(${remaining / duration})`;
      if (running) { void progress.offsetWidth; progress.style.transition = `transform ${remaining}ms linear`; progress.style.transform = 'scaleX(0)'; }
    }
    const pause = () => { clearTimeout(timer); if (started) { remaining = Math.max(0, remaining - (Date.now() - started)); started = 0; } paintProgress(false); };
    const resume = () => { if (!card.isConnected || card.matches(':hover') || card.contains(document.activeElement)) return; clearTimeout(timer); paintProgress(true); started = Date.now(); timer = setTimeout(() => { started = 0; if (card.matches(':hover') || card.contains(document.activeElement)) { remaining = 0; paintProgress(false); return; } dismiss(); }, remaining); };
    function dismiss() {
      clearTimeout(timer);
      const focused = card.contains(document.activeElement);
      card.remove();
      if (focused && trigger?.isConnected) trigger.focus({ preventScroll: true });
    }
    close.addEventListener('click', dismiss);
    card.addEventListener('mouseenter', pause);
    card.addEventListener('mouseleave', resume);
    card.addEventListener('focusin', pause);
    card.addEventListener('focusout', () => queueMicrotask(resume));
    container.appendChild(card);
    while (container.children.length > 3) {
      const oldest = [...container.children].find(n => n !== card && !n.contains(document.activeElement));
      if (!oldest) break;
      oldest.dispatchEvent(new Event('mouseenter'));
      oldest.remove();
    }
    resume();
    return dismiss;
  }
  window.TechnoHubNotify = { show };
})();
