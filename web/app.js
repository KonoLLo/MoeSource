const byId = id => document.getElementById(id);
const labels = { novel: '小说', comic: '漫画' };
const filters = byId('filters').querySelectorAll('button');
const query = byId('query');
let catalog;
let filter = 'all';
let noticeTimer;

function notify(message) {
  const notice = byId('notice');
  clearTimeout(noticeTimer);
  notice.textContent = message;
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, 2800);
}

// Always resolve against the Pages project directory, including on custom domains.
function localURL(path) {
  const url = new URL(path, location.href);
  if (!path || !url.href.startsWith(new URL('./', location.href).href)) {
    throw new Error('无效的站内文件地址');
  }
  return url.href;
}

async function copyAddress(link, label) {
  try {
    await navigator.clipboard.writeText(link.href);
  } catch {
    const selection = window.getSelection();
    selection.selectAllChildren(link);
    try {
      if (!document.execCommand('copy')) throw new Error();
      selection.removeAllRanges();
    } catch {
      notify('已选中订阅地址，请手动复制');
      return;
    }
  }
  notify(label + '订阅地址已复制');
}

async function manage(row) {
  try {
    const { openManager } = await import('./manage.js');
    if (row) await openManager(catalog, row);
    else await openManager(catalog);
  } catch {
    notify('无法打开管理界面，请刷新页面后重试');
  }
}

function makeFeed(kind) {
  const feed = byId('feed-template').content.firstElementChild.cloneNode(true);
  const label = labels[kind] + '源';
  const count = catalog.items.filter(item => item.kind === kind).length;
  feed.dataset.kind = kind;
  feed.querySelector('img').src = './' + kind + '.svg';
  feed.querySelector('h2 span').textContent = label;
  feed.querySelector('small').textContent = count + ' 个';

  const link = feed.querySelector('a');
  link.href = localURL(catalog.feeds[kind]);
  link.textContent = link.href;
  const copy = feed.querySelector('button');
  copy.setAttribute('aria-label', '复制订阅地址（' + label + '）');
  copy.addEventListener('click', () => copyAddress(link, label));
  return feed;
}

function makeRow(item) {
  const row = byId('row-template').content.firstElementChild.cloneNode(true);
  row.dataset.kind = item.kind;
  row.querySelector('.initial').textContent = Array.from(item.name.trim())[0] || '';
  row.querySelector('.source-name').textContent = item.name;
  row.querySelector('.source-key').textContent = item.key;
  row.querySelector('.kind').textContent = labels[item.kind];
  row.querySelector('.version').textContent = item.version || '—';

  const download = row.querySelector('a');
  download.href = localURL(item.download);
  download.download = item.file.split('/').pop();
  download.setAttribute('aria-label', '下载 ' + item.name);
  const edit = row.querySelector('button');
  edit.setAttribute('aria-label', '编辑 ' + item.name);
  edit.addEventListener('click', () => manage(item));
  return row;
}

function renderList() {
  const text = query.value.trim().toLowerCase();
  const items = catalog.items.filter(item =>
    (filter === 'all' || item.kind === filter) &&
    [item.name, item.key, item.sourceKey].some(value => value?.toLowerCase().includes(text))
  );
  for (const button of filters) {
    button.setAttribute('aria-pressed', String(filter === button.value));
  }
  byId('sources').replaceChildren(...items.map(makeRow));
  byId('result-count').textContent = items.length;
  byId('results').textContent = '共 ' + items.length + ' 个源';
  byId('empty').hidden = items.length > 0;
  byId('reset').hidden = !catalog.items.length;
}

async function load() {
  byId('load-error').hidden = true;
  byId('loading').hidden = false;
  try {
    const response = await fetch('./catalog.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    catalog = await response.json();
    renderList();
    byId('feeds').replaceChildren(...Object.keys(labels).map(makeFeed));
    byId('manage').disabled = false;
    byId('library').hidden = false;
  } catch {
    byId('load-error').hidden = false;
  } finally {
    byId('loading').hidden = true;
  }
}

byId('manage').addEventListener('click', () => manage());
byId('retry').addEventListener('click', load);
for (const button of filters) {
  button.addEventListener('click', () => {
    filter = button.value;
    renderList();
  });
}
query.addEventListener('input', renderList);
byId('reset').addEventListener('click', () => {
  query.value = '';
  filter = 'all';
  renderList();
  query.focus();
});
load();
