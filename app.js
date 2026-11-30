(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const items = window.SREZ_LISTINGS || [];
  const pageSize = 6;
  const collator = new Intl.Collator('ru-RU', { numeric: true });
  const numbers = new Intl.NumberFormat('ru-RU');
  const dates = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const canonical = document.querySelector('link[rel="canonical"]').href;
  const query = $('query');
  const city = $('city');
  const minPrice = $('min-price');
  const maxPrice = $('max-price');
  const sort = $('sort');
  const grid = $('grid');
  const dialog = $('detail');
  const filterInputs = [query, city, minPrice, maxPrice];
  const itemByFragment = new Map(items.map(item => [fragment(item), item]));
  const indexedText = new Map(items.map(item => [item, clean(`${item.title} ${item.model} ${storageText(item.storage)} ${item.condition} ${item.seller} ${item.city}`)]));
  let matching = [];
  let shown = pageSize;
  let selected = null;
  let originalHash = '';
  let opener = null;
  let noticeTimer;

  function fragment(item) {
    const raw = String(item.anchor || `lot-${item.id}`).replace(/^#/, '');
    const anchor = /^[a-zA-Z0-9_-]+$/.test(raw) ? raw : `lot-${String(item.id).replace(/[^0-9a-z_-]/gi, '')}`;
    return `#${anchor}`;
  }

  function publicLink(item) {
    return new URL(fragment(item), canonical).href;
  }

  function clean(text) {
    return text.toLocaleLowerCase('ru-RU').normalize('NFKC')
      .replaceAll('ё', 'е').replaceAll('айфон', 'iphone').replaceAll('gb', 'гб')
      .replace(/(?<=\d)\s*(?=гб)/gu, '').trim();
  }

  function asPrice(value) {
    return `${numbers.format(value)} ₽`;
  }

  function storageText(value) {
    return typeof value === 'number' ? `${numbers.format(value)} ГБ` : value;
  }

  function dateText(value) {
    const date = new Date(`${value}T12:00:00Z`);
    return Number.isNaN(date.getTime()) ? value : dates.format(date);
  }

  function articleCount(value) {
    const last = value % 10;
    const lastTwo = value % 100;
    if (last === 1 && lastTwo !== 11) return `${value} объявление`;
    if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${value} объявления`;
    return `${value} объявлений`;
  }

  function element(tag, style, content = '') {
    const node = document.createElement(tag);
    if (style) node.className = style;
    node.textContent = content;
    return node;
  }

  function range() {
    const min = minPrice.value === '' ? 0 : minPrice.valueAsNumber;
    const max = maxPrice.value === '' ? Infinity : maxPrice.valueAsNumber;
    const invalidMin = !minPrice.validity.valid;
    const invalidMax = !maxPrice.validity.valid;
    const orderError = !invalidMin && !invalidMax && min > max;
    const error = invalidMin || invalidMax ? 'Укажи целую цену от 0 до 1 000 000 000 ₽.'
      : orderError ? 'Цена «от» должна быть меньше или равна цене «до».' : '';
    minPrice.setAttribute('aria-invalid', String(invalidMin || orderError));
    maxPrice.setAttribute('aria-invalid', String(invalidMax || orderError));
    $('price-error').textContent = error;
    $('price-error').hidden = !error;
    return { min, max, error };
  }

  function render() {
    const price = range();
    const keywords = clean(query.value).split(/\s+/u).filter(Boolean);
    const selectedCity = city.value;
    const byRecent = (left, right) => right.date.localeCompare(left.date);
    const order = {
      recent: byRecent,
      oldest: (left, right) => -byRecent(left, right),
      cheap: (left, right) => left.price - right.price || byRecent(left, right),
      expensive: (left, right) => right.price - left.price || byRecent(left, right)
    };
    matching = price.error ? [] : items.filter(item => (!selectedCity || item.city === selectedCity)
      && item.price >= price.min && item.price <= price.max
      && keywords.every(keyword => indexedText.get(item).includes(keyword)))
      .sort(order[sort.value] || byRecent);
    grid.replaceChildren(...matching.slice(0, shown).map(makeCard));
    updateResultCount();
    $('reset').disabled = !price.error && sort.value === 'recent' && filterInputs.every(input => !input.value);
    $('export').disabled = matching.length === 0;
    $('empty-state').hidden = matching.length !== 0;
    $('empty-title').textContent = price.error ? 'Проверь диапазон цен' : 'Объявлений не найдено';
    $('empty-text').textContent = price.error ? 'Поправь цену или сбрось фильтры.' : 'Попробуй другой запрос или измени диапазон цен.';
  }

  function updateResultCount() {
    const total = matching.length;
    $('result-count').textContent = total > shown ? `${articleCount(total)} · показано ${shown}` : articleCount(total);
    $('load').hidden = total <= shown;
  }

  function makeCard(item) {
    const card = element('article', 'lot');
    const link = element('a', 'lot-link');
    link.href = fragment(item);
    link.setAttribute('aria-label', `Смотреть объявление «${item.title}»`);
    link.addEventListener('click', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      originalHash = itemByFragment.has(location.hash) ? '' : location.hash;
      opener = link;
      setHash(fragment(item), false);
      showDetail(item);
    });
    const media = element('div', 'lot-media');
    const photo = element('img');
    photo.alt = '';
    photo.src = item.photo;
    photo.width = 520;
    photo.height = 360;
    photo.loading = 'lazy';
    media.append(photo);
    if (item.condition) media.append(element('span', 'lot-condition', item.condition));
    const content = element('div', 'lot-info');
    const facts = element('div', 'lot-facts');
    const date = element('time', 'lot-date', dateText(item.date));
    date.dateTime = item.date;
    facts.append(element('span', '', item.city), date);
    content.append(element('h3', 'lot-title', item.title), element('strong', 'lot-price', asPrice(item.price)),
      facts, element('p', 'lot-seller', `Продавец · ${item.seller}`));
    link.append(media, content);
    card.append(link);
    return card;
  }

  function setHash(hash, replace) {
    const target = new URL(location.href);
    target.hash = hash;
    try {
      if (replace) history.replaceState(history.state, '', target.href);
      else history.pushState(history.state, '', target.href);
    } catch {
      if (replace) location.replace(target.href);
      else location.hash = hash;
    }
  }

  function showDetail(item) {
    selected = item;
    $('detail-title').textContent = item.title;
    $('detail-price').textContent = asPrice(item.price);
    $('detail-city').textContent = item.city;
    $('detail-date').dateTime = item.date;
    $('detail-date').textContent = dateText(item.date);
    $('detail-seller').textContent = item.seller;
    $('detail-model').textContent = item.model;
    $('detail-storage').textContent = storageText(item.storage);
    $('detail-condition').textContent = item.condition;
    $('detail-description').textContent = item.description;
    $('detail-image').src = item.photo;
    $('detail-image').alt = `Иллюстрация ${item.model}`;
    $('detail-status').textContent = '';
    if (!dialog.open) dialog.showModal();
  }

  function syncHash() {
    const active = itemByFragment.get(location.hash);
    if (active && active !== selected) showDetail(active);
    else if (!active && dialog.open) dialog.close();
  }

  function resetFilters() {
    $('filters').reset();
    sort.value = 'recent';
    shown = pageSize;
    render();
    query.focus();
  }

  function announce(message) {
    const notice = $('notice');
    notice.hidden = false;
    notice.textContent = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { notice.hidden = true; }, 3500);
  }

  async function copyLink() {
    if (!selected) return;
    const status = $('detail-status');
    const url = publicLink(selected);
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'Ссылка скопирована.';
    } catch {
      const field = element('input');
      field.readOnly = true;
      field.value = url;
      field.setAttribute('aria-label', 'Ссылка на объявление');
      status.replaceChildren(field);
      field.focus();
      field.select();
    }
  }

  function exportResults() {
    if (!matching.length) return;
    const headers = ['Название', 'Цена, ₽', 'Ссылка', 'Город', 'Дата', 'Продавец'];
    const rows = matching.map(item => [item.title, item.price, publicLink(item), item.city, item.date, item.seller]);
    try {
      const url = URL.createObjectURL(window.createSrezWorkbook(headers, rows));
      const download = element('a');
      download.href = url;
      download.download = 'srez-demo.xlsx';
      document.body.append(download);
      download.click();
      download.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      announce(`В выгрузке ${articleCount(rows.length)}.`);
    } catch {
      announce('Не удалось сохранить Excel. Попробуй ещё раз.');
    }
  }

  for (const value of [...new Set(items.map(item => item.city))].sort(collator.compare)) {
    city.add(new Option(value, value));
  }
  for (const field of [...filterInputs, sort]) {
    field.addEventListener(field.tagName === 'SELECT' ? 'change' : 'input', () => {
      shown = pageSize;
      render();
    });
  }
  $('filters').addEventListener('submit', event => event.preventDefault());
  $('reset').addEventListener('click', resetFilters);
  $('empty-reset').addEventListener('click', resetFilters);
  $('load-more').addEventListener('click', () => {
    const next = matching.slice(shown, shown + pageSize).map(makeCard);
    grid.append(...next);
    shown += pageSize;
    updateResultCount();
    next[0]?.querySelector('a').focus({ preventScroll: true });
  });
  $('close').addEventListener('click', () => dialog.close());
  $('copy-link').addEventListener('click', copyLink);
  $('export').addEventListener('click', exportResults);
  dialog.addEventListener('close', () => {
    if (selected && location.hash === fragment(selected)) setHash(originalHash, true);
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
    selected = null;
    originalHash = '';
  });
  window.addEventListener('hashchange', syncHash);
  window.addEventListener('popstate', syncHash);
  render();
  syncHash();
})();
