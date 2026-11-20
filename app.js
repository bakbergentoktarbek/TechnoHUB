(function() {
  'use strict';
  const profile = userProfiles.asan;
  const userProfile = {
    name: profile.name,
    orderNumber: profile.currentOrder.id,
    orderDate: profile.currentOrder.date,
    orderTotal: profile.currentOrder.total,
    orderItem: profile.currentOrder.productName,
    orderStatusIndex: profile.currentOrder.steps.findIndex(step => step.active)
  };

  // State
  let currentCategory = 'all';
  let searchQuery = '';
  let diffHighlightEnabled = true;
  let cart = readSaved('technohub-cart', []);
  let orders = readSaved('technohub-orders', []);
  let selectedProduct = null;
  let compareIds = ['studio-headphones-pro', 'air-buds-minimal'];
  const selectedFilters = new Set();
  let checkoutItems = [];
  let checkoutFromCart = false;
  let dialogTrigger = null;
  let currentView = 'home';
  let checkoutBusy = false;
  let confirmationAction = null;

  function confirmAction(title, message, label, action) {
    const dialog = document.getElementById('actionDialog');
    dialog._trigger = document.activeElement;
    document.getElementById('actionTitle').textContent = title;
    document.getElementById('actionMessage').textContent = message;
    document.getElementById('actionConfirm').textContent = label;
    confirmationAction = action;
    if (!dialog.open) dialog.showModal();
    document.getElementById('actionCancel').focus();
  }

  // Format KZT currency: "539 000 ₸"
  function formatKZT(amount) {
    return new Intl.NumberFormat('kk-KZ', { maximumFractionDigits: 0 }).formatToParts(Number(amount)).map(part => part.type === 'group' ? ' ' : part.value).join('') + ' ₸';
  }

  // 2. View Navigation System
  function navigateTo(viewName) {
    if (!['home', 'compare', 'profile', 'login', 'product', 'cart'].includes(viewName)) {
      viewName = 'home';
    }
    closeCheckout();
    currentView = viewName;
    document.getElementById('mobileNav').open = false;
    if (viewName === 'profile') renderOrders();

    // Toggle view containers
    document.querySelectorAll('.page-view').forEach(el => {
      el.classList.remove('active');
    });

    const activeTarget = document.getElementById(`view-${viewName}`);
    if (activeTarget) {
      activeTarget.classList.add('active');
    }

    document.getElementById('headerNavCenter').hidden = viewName === 'login';
    document.getElementById('headerNavActions').hidden = viewName === 'login';
    document.querySelector('.skip-link').href = `#view-${viewName}`;
    document.title = `${viewName === 'product' && selectedProduct ? selectedProduct.name : {home:'Заманауи техника', compare:'Тауарларды салыстыру', cart:'Себет', profile:'Жеке кабинет', login:'Жүйеге кіру'}[viewName]} — TechnoHub`;
    if (viewName === 'compare') renderComparisonTable();
    if (window.location.hash !== (viewName === 'product' && selectedProduct ? `#product/${selectedProduct.id}` : `#${viewName}`)) {
      window.location.hash = viewName === 'product' && selectedProduct ? `product/${selectedProduct.id}` : viewName;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // 3. Catalog Rendering
  function renderCatalogGrid() {
    const container = document.getElementById('productsGridContainer');
    if (!container) return;

    const q = searchQuery.toLowerCase().trim();
    let filtered = products.filter(p => (currentCategory === 'all' || p.category === currentCategory)
      && (!q || [p.name, p.subtitle, p.categoryName, p.badge, p.specSummary].join(' ').toLowerCase().includes(q))
      && matchesSelectedFilters(p));
    document.getElementById('resultCount').textContent = `${filtered.length} тауар`;
    document.getElementById('activeFilters').innerHTML = [...selectedFilters].map(f => `<button class="filter-chip" onclick="toggleFilter('${f}')">${f} ×</button>`).join('');
    try {
      container.innerHTML = filtered.length ? filtered.map(productCard).join('') : '<div class="empty-state ux-state" role="status"><h3>Тауар табылмады</h3><p>Бұл іздеу мен сүзгілерге сай тауар жоқ. Сүзгілерді тазалап, қайта іздеңіз.</p><button class="btn-add-cart" onclick="resetCatalogSearch()">Сүзгілерді тазалау</button></div>';
    } catch {
      container.innerHTML = '<div class="empty-state ux-state" role="alert"><h3>Тауарларды көрсету мүмкін болмады</h3><p>Таңдалған сүзгілер сақталды. Тізімді қайта көрсетіп көріңіз.</p><button class="btn-add-cart" onclick="retryCatalog()">Қайта көрсету</button></div>';
    }
    document.querySelector('.hero-container').hidden = Boolean(q || currentCategory !== 'all' || selectedFilters.size);
    document.getElementById('catalogLayout').classList.toggle('filtered', Boolean(q || currentCategory !== 'all' || selectedFilters.size));
  }

  function matchesFilter(p, f) {
    if (f === 'Apple M3') return /^Apple M3(?: \(|$)/.test(p.specs['Процессор'] || '');
    const text = [p.specSummary, ...Object.values(p.specs)].join(' ').replace(/\s/g, '').toLowerCase();
    return text.includes(f.replace(/\s/g, '').toLowerCase());
  }

  function matchesSelectedFilters(product) {
    // Alternatives within a group are combined with OR, groups with AND.
    return [...document.querySelectorAll('.filter-body fieldset')].every(group => {
      const options = [...group.querySelectorAll('[data-filter]')].map(input => input.dataset.filter).filter(value => selectedFilters.has(value));
      return !options.length || options.some(value => matchesFilter(product, value));
    });
  }

  function toggleFilter(value) {
    selectedFilters.has(value) ? selectedFilters.delete(value) : selectedFilters.add(value);
    document.querySelectorAll('[data-filter]').forEach(input => input.checked = selectedFilters.has(input.dataset.filter));
    renderCatalogGrid();
  }

  function clearFilters() {
    selectedFilters.clear();
    document.querySelectorAll('[data-filter]').forEach(input => input.checked = false);
    renderCatalogGrid();
  }

  function productCard(p) {
    return `<article class="gadget-card" data-id="${p.id}">
      <a class="gadget-img-box" href="#product/${p.id}" onclick="openProduct('${p.id}'); return false;"><img src="${p.image}" alt="${escapeHTML(p.name)}" loading="lazy"></a>
      <div class="gadget-tags-row">${p.tags.map(t => `<span class="gadget-tag">${escapeHTML(t)}</span>`).join('')}</div>
      <h3 class="gadget-title"><a href="#product/${p.id}" onclick="openProduct('${p.id}'); return false;">${escapeHTML(p.name)}</a></h3>
      <p class="gadget-description">${escapeHTML(p.subtitle)}</p>
      <div class="gadget-bottom-row"><div class="gadget-price">${formatKZT(p.price)}</div><button class="btn-add-cart" onclick="addToCart('${p.id}')">Себетке қосу</button></div>
    </article>`;
  }

  function filterCategory(cat) {
    currentCategory = cat;
    searchQuery = '';
    clearFilters();
    const searchInput = document.getElementById('searchInput');
    if (searchInput) searchInput.value = '';

    // Update active class on nav links
    document.querySelectorAll('#headerNavCenter .header-nav-link').forEach(link => {
      link.classList.remove('active');
    });

    const activeLink = Array.from(document.querySelectorAll('#headerNavCenter .header-nav-link')).find(link => {
      const href = link.getAttribute('onclick') || '';
      return href.includes(`'${cat}'`);
    });
    if (activeLink) activeLink.classList.add('active');

    // Section title update
    const titleEl = document.querySelector('.catalog-section-title');
    if (titleEl) {
      if (cat === 'all') titleEl.textContent = 'Танымал гаджеттер';
      else if (cat === 'laptops') titleEl.textContent = 'Ноутбуктер';
      else if (cat === 'smartphones') titleEl.textContent = 'Смартфондар';
      else if (cat === 'audio') titleEl.textContent = 'Аудио';
      else if (cat === 'accessories') titleEl.textContent = 'Аксессуарлар';
    }

    navigateTo('home');
    renderCatalogGrid();
  }

  function handleSearch(val) {
    searchQuery = val;
    if (currentView !== 'home') navigateTo('home');
    renderCatalogGrid();
  }

  function toggleSearchInput() {
    const bar = document.getElementById('searchBarInline');
    const input = document.getElementById('searchInput');
    if (!bar) return;
    if (bar.style.display === 'none' || !bar.style.display) {
      bar.style.display = 'flex';
      document.querySelector('.site-header').classList.add('search-open');
      if (input) input.focus();
    } else {
      bar.style.display = 'none';
      document.querySelector('.site-header').classList.remove('search-open');
      if (searchQuery) {
        searchQuery = '';
        if (input) input.value = '';
        renderCatalogGrid();
      }
    }
  }

  function scrollToCatalog() {
    const el = document.getElementById('catalogGridSection');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }

  // 4. Comparison Table Rendering (Screenshot 4)
  function renderComparisonTable() {
    const tbody = document.getElementById('comparisonTableBody');
    if (!tbody) return;

    const items = compareIds.map(id => products.find(p => p.id === id)).filter(Boolean);
    document.querySelector('.compare-title').textContent = 'Тауарларды салыстыру';
    document.getElementById('comparisonTableHead').innerHTML = `<tr><th scope="col">Сипаттама</th>${items.map((p, i) => `<th scope="col"><img class="compare-product-image" src="${p.image}" alt="${escapeHTML(p.name)}"><label class="sr-only" for="compareSelect${i}">Салыстыратын тауар ${i + 1}</label><select id="compareSelect${i}" onchange="changeComparison(${i}, this.value)">${products.map(option => `<option value="${option.id}" ${option.id === p.id ? 'selected' : ''}>${escapeHTML(option.name)}</option>`).join('')}</select><strong class="compare-product-price">${formatKZT(p.price)}</strong><button class="btn-add-cart" onclick="addToCart('${p.id}')">Себетке қосу</button></th>`).join('')}</tr>`;
    const labels = [...new Set(items.flatMap(p => Object.keys(p.specs))), 'Бағасы'];
    tbody.innerHTML = labels.map(label => {
      const values = items.map(p => label === 'Бағасы' ? formatKZT(p.price) : p.specs[label] || '—');
      const differs = new Set(values.map(v => v.trim().replace(/\s+/g, ' ').toLowerCase())).size > 1;
      return `<tr><th scope="row">${escapeHTML(label)}${termInfo(label)}</th>${values.map(v => `<td class="${diffHighlightEnabled && differs ? 'highlight-diff' : ''}">${escapeHTML(v)}</td>`).join('')}</tr>`;
    }).join('');
    document.getElementById('btnToggleDiff').setAttribute('aria-pressed', String(diffHighlightEnabled));
  }

  function changeComparison(index, id) { compareIds[index] = id; renderComparisonTable(); }

  function toggleComparisonHighlight() {
    diffHighlightEnabled = !diffHighlightEnabled;
    const label = document.getElementById('diffToggleLabel');
    if (label) {
      label.textContent = `Айырмашылықтарды белгілеу (${diffHighlightEnabled ? 'Қосулы' : 'Өшірулі'})`;
    }
    renderComparisonTable();
  }

  // 5. Auth / Login Handling (Screenshot 1)
  function handleLoginSubmit(e) {
    if (e && e.preventDefault) e.preventDefault();
    const phoneInput = document.getElementById('loginPhoneInput');
    const contact = phoneInput ? phoneInput.value.trim() : '+7 (707) 789-00-11';
    
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) || /^7\d{10}$/.test(contact.replace(/\D/g, ''));
    phoneInput.setAttribute('aria-invalid', String(!valid));
    document.getElementById('loginError').textContent = valid ? '' : 'Телефон нөмірін немесе Email дұрыс енгізіңіз.';
    if (!valid) { phoneInput.focus(); return; }
    showToast(`Демонстрациялық кіру. Қош келдіңіз, ${userProfile.name}!`);
    setTimeout(() => {
      navigateTo('profile');
    }, 400);
  }

  function handleGoogleLogin() {
    showToast('Google арқылы демонстрациялық кіру');
    setTimeout(() => {
      navigateTo('profile');
    }, 400);
  }

  // 6. Cart Management
  function addToCart(productId) {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    const existing = cart.find(item => item.id === productId);
    if (product.stock !== undefined && (existing?.quantity || 0) >= product.stock) { showToast('Қоймадағы қалдық жеткіліксіз.', 'warning'); return; }
    if (existing) {
      existing.quantity += 1;
    } else {
      cart.push({
        id: product.id,
        name: product.name,
        price: product.price,
        image: product.image,
        quantity: 1
      });
    }

    updateCartUI();
    TechnoHubNotify.show(product.name, 'success', 'toastContainer', { product, duration:4000, onAction:openCartDrawer });
    const counter = document.getElementById('cartBtnText');
    if (counter && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      counter.classList.remove('cart-count-pulse');
      void counter.offsetWidth;
      counter.classList.add('cart-count-pulse');
    }
  }

  function removeFromCart(productId) {
    const item = cart.find(item => item.id === productId);
    if (!item) return;
    confirmAction('Тауарды себеттен алып тастау керек пе?', `${item.name} себеттен алынады. Оны кейін каталогтан қайта қоса аласыз.`, 'Себеттен алып тастау', () => {
      cart = cart.filter(item => item.id !== productId);
      updateCartUI();
      showToast('Тауар себеттен алынды. Каталогтан қайта қоса аласыз.');
    });
  }

  function updateCartQuantity(productId, delta) {
    const item = cart.find(i => i.id === productId);
    if (!item) return;
    const product = products.find(p => p.id === productId);
    if (delta > 0 && product?.stock !== undefined && item.quantity >= product.stock) { showToast('Қоймадағы қалдық жеткіліксіз.', 'warning'); return; }
    if (item.quantity + delta <= 0) {
      removeFromCart(productId);
    } else {
      item.quantity += delta;
      updateCartUI();
    }
  }

  function updateCartUI() {
    save('technohub-cart', cart);
    const totalCount = cart.reduce((sum, item) => sum + item.quantity, 0);
    const totalPrice = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

    const cartBtnText = document.getElementById('cartBtnText');
    if (cartBtnText) {
      cartBtnText.textContent = `Себет (${totalCount})`;
    }

    const itemsContainer = document.getElementById('cartItemsList');
    if (itemsContainer) {
      if (cart.length === 0) {
        itemsContainer.innerHTML = `
          <div style="text-align: center; padding: 48px 16px; color: var(--text-muted); font-size: 14px;">
            <h2>Себетіңіз бос</h2><p>Таңдалған тауарлар осы жерде көрсетіледі. Каталогтан өзіңізге керегін табыңыз.</p><button class="btn-add-cart" onclick="navigateTo('home')">Каталогқа өту</button>
          </div>
        `;
      } else {
        itemsContainer.innerHTML = cart.map(item => `<article class="cart-item">
          <img src="${item.image}" alt="${escapeHTML(item.name)}"><div class="cart-item-info"><h3>${escapeHTML(item.name)}</h3><p>${formatKZT(item.price)}</p>
          <div class="quantity-control"><button onclick="updateCartQuantity('${item.id}', -1)" aria-label="Санын азайту">−</button><span aria-label="Саны">${item.quantity}</span><button onclick="updateCartQuantity('${item.id}', 1)" aria-label="Санын көбейту">+</button></div></div>
          <div class="cart-item-total"><strong>${formatKZT(item.price * item.quantity)}</strong><button class="text-button" onclick="removeFromCart('${item.id}')">Жою</button></div></article>`).join('');
      }
    }

    const unavailable = cart.filter(item => { const p = products.find(p => p.id === item.id); return !p || (p.stock !== undefined && item.quantity > p.stock); });
    document.getElementById('cartStockWarning')?.remove();
    if (unavailable.length) {
      const warning = document.createElement('div'); warning.id = 'cartStockWarning'; warning.className = 'ux-state ux-warning'; warning.setAttribute('role', 'status');
      warning.innerHTML = '<h3>Қоймадағы қалдық өзгерді</h3><p>Кейбір тауарлардың саны қолжетімді қордан көп. Рәсімдеуді жалғастыру үшін себетті жаңартыңыз.</p><button class="btn-add-cart" onclick="adjustCartStock()">Себетті жаңарту</button>';
      itemsContainer?.before(warning);
    }
    document.getElementById('checkoutCartButton').disabled = cart.length === 0 || unavailable.length > 0;
    document.getElementById('cartSubtotal').textContent = formatKZT(totalPrice);
    const totalEl = document.getElementById('cartTotalPrice');
    if (totalEl) {
      totalEl.textContent = formatKZT(totalPrice);
    }
  }

  function openCartDrawer() { updateCartUI(); navigateTo('cart'); }
  function closeCartDrawer() { navigateTo('home'); }
  function checkoutCart() {
    if (!cart.length) return;
    Marketplace.applyCatalog(products); updateCartUI();
    if (document.getElementById('checkoutCartButton').disabled) return;
    checkoutFromCart = true;
    checkoutItems = cart.map(item => ({ ...item }));
    openCheckout();
  }

  // 7. Toast System
  function showToast(message, type = 'success') {
    return TechnoHubNotify.show(message, type);
  }

  // 8. Hash Change Listener
  window.addEventListener('hashchange', () => {
    const hash = window.location.hash.replace('#', '') || 'home';
    if (hash.startsWith('product/')) {
      const id = hash.slice(8);
      if (currentView !== 'product' || !selectedProduct || selectedProduct.id !== id) openProduct(id);
      return;
    }
    if (hash && hash !== currentView) {
      navigateTo(hash);
    }
  });

  // Initial Load
  document.addEventListener('DOMContentLoaded', () => {
    const heroProduct = products.find(p => p.id === 'studio-headphones-pro');
    if (heroProduct) document.querySelector('.hero-img-card img').src = heroProduct.image;
    cart.forEach(item => { const p = products.find(p => p.id === item.id); if (p) item.image = p.image; });
    const initialHash = window.location.hash.replace('#', '') || 'home';
    renderCatalogGrid();
    renderComparisonTable();
    updateCartUI();
    if (initialHash.startsWith('product/')) openProduct(initialHash.slice(8));
    else navigateTo(initialHash);
    renderOrders();
    document.querySelectorAll('.filter-body legend').forEach(legend => legend.insertAdjacentHTML('beforeend', termInfo(legend.textContent)));
    const mobileFilters = matchMedia('(max-width: 800px)');
    const setFilterLayout = () => { document.querySelector('.filter-panel').open = !mobileFilters.matches; };
    setFilterLayout();
    mobileFilters.addEventListener('change', setFilterLayout);
  });

  // Export functions to window
  window.navigateTo = navigateTo;
  window.filterCategory = filterCategory;
  window.handleSearch = handleSearch;
  window.toggleSearchInput = toggleSearchInput;
  window.scrollToCatalog = scrollToCatalog;
  window.toggleComparisonHighlight = toggleComparisonHighlight;
  window.handleLoginSubmit = handleLoginSubmit;
  window.handleGoogleLogin = handleGoogleLogin;
  window.addToCart = addToCart;
  window.removeFromCart = removeFromCart;
  window.updateCartQuantity = updateCartQuantity;
  window.openCartDrawer = openCartDrawer;
  window.closeCartDrawer = closeCartDrawer;
  window.checkoutCart = checkoutCart;
  window.showToast = showToast;

  function escapeHTML(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function readSaved(key, fallback) {
    try { const value = JSON.parse(localStorage.getItem(key)); return Array.isArray(value) ? value : fallback; } catch { return fallback; }
  }
  function save(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Shop remains usable without storage. */ } }
  const terms = {
    RAM: 'Жедел жад. Бірнеше бағдарламамен бір уақытта жұмыс істеуге көмектеседі.',
    SSD: 'Файлдарды сақтайтын жылдам жад. Көлемі үлкен болса, көбірек файл сыяды.',
    ANC: 'Сыртқы шуды бәсеңдетеді. Музыканы тыныш тыңдауға көмектеседі.',
    OLED: 'Әр пикселі жеке жарық беретін экран. Қара түс терең әрі анық көрінеді.',
    '120Hz': 'Экран секундына 120 рет жаңарады. Қозғалыс пен айналдыру бірқалыпты көрінеді.',
    IP68: 'Су мен шаңға төзімділік деңгейі. Нақты шектеулерді өндірушіден тексеріңіз.'
  };
  function termInfo(label) {
    const key = label.includes('Жедел') ? 'RAM' : label.includes('Тұрақты') ? 'SSD' : Object.keys(terms).find(t => label.includes(t));
    return key ? `<span class="term-help"><button class="info-button" type="button" aria-label="${key}: ${terms[key]}" aria-expanded="false" onclick="toggleTerm(this)">i</button><span role="tooltip">${terms[key]}</span></span>` : '';
  }
  function toggleTerm(button) { button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true')); }
  function openProduct(id) {
    const p = products.find(item => item.id === id);
    if (!p) { navigateTo('home'); return; }
    selectedProduct = p;
    document.getElementById('productDetail').innerHTML = `<a class="header-back-link" href="#home" onclick="navigateTo('home'); return false;">← Каталогқа қайту</a>
      <div class="product-detail-layout"><div class="product-gallery"><img src="${p.image}" alt="${escapeHTML(p.name)}"></div>
      <div class="product-detail-info"><span class="eyebrow">${escapeHTML(p.categoryName)}</span><h1>${escapeHTML(p.name)}</h1><div class="detail-price">${formatKZT(p.price)}</div><p class="detail-description">${escapeHTML(p.subtitle)}</p>
      <div class="product-config">${['Жедел жад', 'Тұрақты жад'].filter(k => p.specs[k]).map(k => `<fieldset><legend>${k} ${termInfo(k)}</legend><button class="config-option selected" aria-pressed="true" type="button">${escapeHTML(p.specs[k])}</button></fieldset>`).join('')}</div>
      ${p.specs['Жедел жад'] || p.specs['Тұрақты жад'] ? '<p class="config-note">Каталогта көрсетілген конфигурация.</p>' : ''}
      <div class="benefits">${[p.specSummary, p.displaySummary].map(text => `<p>${escapeHTML(text)}</p>`).join('')}</div>
      <div class="detail-actions"><button class="hero-btn-cta" onclick="addToCart('${p.id}')">Себетке қосу</button><button class="btn-add-cart" onclick="compareProduct('${p.id}')">Салыстыру</button><button class="text-button" onclick="quickBuy('${p.id}')">1 басу арқылы сатып алу</button></div></div></div>
      <section class="product-specifications"><h2>Сипаттамалар</h2><dl>${Object.entries(p.specs).map(([k,v]) => `<div><dt>${escapeHTML(k)}${termInfo(k)}</dt><dd>${escapeHTML(v)}</dd></div>`).join('')}</dl><div class="technical-help">${Object.keys(terms).filter(term => [p.specSummary, p.subtitle, ...Object.values(p.specs)].join(' ').includes(term)).map(term => `<span>${term}${termInfo(term)}</span>`).join('')}</div></section>`;
    navigateTo('product');
  }
  function compareProduct(id) { compareIds[0] = id; if (compareIds[1] === id) compareIds[1] = products.find(p => p.id !== id).id; navigateTo('compare'); }
  function quickBuy(id) {
    const p = products.find(item => item.id === id);
    checkoutFromCart = false;
    checkoutItems = [{id:p.id, name:p.name, price:p.price, image:p.image, quantity:1}];
    openCheckout();
  }
  function openCheckout() {
    dialogTrigger = document.activeElement;
    const dialog = document.getElementById('checkoutDialog');
    document.getElementById('checkoutForm').hidden = false;
    document.getElementById('checkoutSuccess').hidden = true;
    document.getElementById('checkoutError').textContent = '';
    document.getElementById('checkoutPhone').removeAttribute('aria-invalid');
    document.getElementById('checkoutSummary').innerHTML = checkoutItems.map(item => `<p>${escapeHTML(item.name)} <span>× ${item.quantity}</span></p>`).join('') + `<strong>${formatKZT(checkoutItems.reduce((s, i) => s + i.price * i.quantity, 0))}</strong>`;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    document.getElementById('checkoutPhone').focus();
  }
  function closeCheckout() {
    const dialog = document.getElementById('checkoutDialog');
    if (dialog && dialog.open) dialog.close();
    document.body.style.overflow = '';
  }
  async function submitCheckout(event) {
    event.preventDefault();
    if (checkoutBusy) return;
    const input = document.getElementById('checkoutPhone');
    Marketplace.applyCatalog(products);
    if (checkoutItems.some(i => {const p=products.find(p=>p.id===i.id);return !p || p.price!==i.price || (p.stock!==undefined && p.stock<i.quantity);})) {
      document.getElementById('checkoutError').textContent='Тауар бағасы, қолжетімділігі немесе қалдығы өзгерді. Себетті жаңартып, қайталап көріңіз.';
      return;
    }
    if (!/^7\d{10}$/.test(input.value.replace(/\D/g, ''))) {
      input.setAttribute('aria-invalid', 'true');
      document.getElementById('checkoutError').textContent = 'Телефон нөмірін тексеріңіз. +7 және 10 сан түрінде енгізіңіз.';
      input.focus(); return;
    }
    input.removeAttribute('aria-invalid');
    document.getElementById('checkoutError').textContent = '';
    const form = document.querySelector('#checkoutForm form'), button = form.querySelector('[type="submit"]');
    checkoutBusy = true; form.setAttribute('aria-busy', 'true'); button.disabled = true;
    button.textContent = 'Жіберілуде…';
    document.getElementById('checkoutProgress').hidden = false;
    try {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const dateParts = Object.fromEntries(new Intl.DateTimeFormat('kk-KZ', { timeZone:'Asia/Qyzylorda', day:'2-digit', month:'2-digit', year:'numeric' }).formatToParts(new Date()).map(part => [part.type, part.value]));
    const order = { id: String(Date.now()).slice(-7), date: `${dateParts.day}.${dateParts.month}.${dateParts.year}`, items:checkoutItems.map(item => ({...item})), total:checkoutItems.reduce((s, i) => s + i.price * i.quantity, 0), status:0 };
    Marketplace.splitOrder(order, input.value);
    orders.unshift(order); save('technohub-orders', orders);
    if (checkoutFromCart) { cart = []; updateCartUI(); }
    document.getElementById('checkoutForm').hidden = true;
    document.getElementById('checkoutSuccess').hidden = false;
    document.getElementById('successOrderNumber').textContent = `Тапсырыс #${order.id} қабылданды`;
    renderOrders();
    document.getElementById('successOrderNumber').setAttribute('tabindex', '-1');
    document.getElementById('successOrderNumber').focus();
    } catch {
      document.getElementById('checkoutError').textContent = 'Тапсырысты сақтау мүмкін болмады. Енгізілген нөмір сақталды. Браузер жадын тексеріп, қайтадан көріңіз.';
    } finally {
      checkoutBusy = false; form.removeAttribute('aria-busy'); button.disabled = false; button.textContent = 'Тапсырысты растау';
      document.getElementById('checkoutProgress').hidden = true;
    }
  }
  function renderOrders() {
    Marketplace.syncOrders(orders);
    const current = orders[0] || { id:userProfile.orderNumber, date:userProfile.orderDate, total:userProfile.orderTotal, items:[{name:userProfile.orderItem, quantity:1, price:userProfile.orderTotal}], status:userProfile.orderStatusIndex };
    document.getElementById('currentOrderTitle').textContent = `Ағымдағы тапсырыс #${current.id}`;
    document.querySelector('.order-box-date').textContent = `Тапсырыс күні: ${current.date}`;
    document.querySelector('.order-box-amount').textContent = formatKZT(current.total);
    document.querySelector('.order-item-title').textContent = current.items.map(item => `${item.name} × ${item.quantity}`).join(', ');
    document.querySelector('.order-stepper-line').innerHTML = ['Қабылданды','Жинақталуда','Жолда','Жеткізілді'].map((label,index) => `<div class="stepper-step ${index < current.status ? 'completed' : index === current.status ? 'active' : ''}" ${index === current.status ? 'aria-current="step"' : ''}><div class="stepper-dot">${index < current.status ? '✓' : index + 1}</div><span>${label}${index === current.status ? '<small>Ағымдағы кезең</small>' : ''}</span></div>`).join('');
    const parts = Marketplace.orderParts(current.id);
    let sections = document.getElementById('sellerOrderSections');
    if (!sections) { sections = document.createElement('div'); sections.id='sellerOrderSections'; document.querySelector('.order-stepper-line').after(sections); }
    sections.innerHTML = parts.map(p => `<div class="history-row"><div><strong>${escapeHTML(p.storeName)}</strong><p>${escapeHTML(p.items.map(i=>i.name+' ×'+i.quantity).join(', '))}</p></div><span>${p.status==='CANCELLED'?'Бас тартылды':Marketplace.labels[Marketplace.statusIndex(p.status)]}</span></div>`).join('');
    document.getElementById('orderHistory').innerHTML = orders.length ? orders.map(order => `<div class="history-row"><div><strong>#${order.id}</strong><p>${order.date}</p></div><strong>${formatKZT(order.total)}</strong><span>${Marketplace.labels[order.status] || 'Қабылданды'}</span></div>`).join('') : '<p class="muted">Жаңа тапсырыстарыңыз осы жерде көрсетіледі.</p>';
  }
  function downloadReceipt() {
    const order = orders[0];
    const text = order ? `TECHNOHUB\nТапсырыс #${order.id}\n${order.date}\n${order.items.map(i => `${i.name} × ${i.quantity} — ${formatKZT(i.price * i.quantity)}`).join('\n')}\nБарлығы: ${formatKZT(order.total)}\nДемонстрациялық түбіртек` : `TECHNOHUB\nТапсырыс #${userProfile.orderNumber}\n${userProfile.orderItem}\n${formatKZT(userProfile.orderTotal)}\nДемонстрациялық түбіртек`;
    const url = URL.createObjectURL(new Blob(['\ufeff' + text], {type:'text/plain;charset=utf-8'}));
    const link = document.createElement('a'); link.href = url; link.download = `TechnoHub-${order ? order.id : userProfile.orderNumber}.txt`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  document.getElementById('checkoutDialog').addEventListener('click', event => {
    const dialog = event.currentTarget, box = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) closeCheckout();
  });
  document.getElementById('checkoutDialog').addEventListener('close', () => { document.body.style.overflow = ''; if (dialogTrigger && dialogTrigger.isConnected) dialogTrigger.focus(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') document.querySelectorAll('.info-button[aria-expanded="true"]').forEach(b => b.setAttribute('aria-expanded','false')); });
  Object.assign(window, {toggleFilter, clearFilters, openProduct, changeComparison, toggleTerm, compareProduct, quickBuy, closeCheckout, submitCheckout, downloadReceipt});
  window.retryCatalog = renderCatalogGrid;
  window.resetCatalogSearch = () => { searchQuery = ''; currentCategory = 'all'; document.getElementById('searchInput').value = ''; clearFilters(); };
  window.adjustCartStock = () => {
    Marketplace.applyCatalog(products);
    cart = cart.flatMap(item => { const p = products.find(p => p.id === item.id); const quantity = p ? Math.min(item.quantity, p.stock ?? item.quantity) : 0; return quantity > 0 ? [{...item, quantity}] : []; });
    updateCartUI(); showToast('Себет қолжетімді қалдыққа сай жаңартылды.');
  };
  document.getElementById('actionCancel').addEventListener('click', () => document.getElementById('actionDialog').close());
  document.getElementById('actionConfirm').addEventListener('click', () => { const action = confirmationAction; confirmationAction = null; document.getElementById('actionDialog').close(); action?.(); });
  document.getElementById('actionDialog').addEventListener('close', event => { if (event.target.open) return; confirmationAction = null; const trigger = event.target._trigger; if (trigger?.isConnected) trigger.focus(); else (document.querySelector('#cartItemsList button') || document.getElementById('checkoutCartButton')).focus(); });
  window.addEventListener('storage', event => {
    if (event.key !== Marketplace.key) return;
    Marketplace.applyCatalog(products);
    orders=readSaved('technohub-orders', []);
    renderCatalogGrid(); renderComparisonTable(); renderOrders();
    if(currentView==='product' && selectedProduct) openProduct(selectedProduct.id);
  });

})();
