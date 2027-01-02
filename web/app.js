import { mountListenRoutes } from './listenRoutes.js';
const byId = id => document.getElementById(id);
const labels = { novel: '小说', comic: '漫画', listen: '听书' };
const filters = byId('filters').querySelectorAll('button');
const query = byId('query');
let catalog;
let filter = 'all';
let listening = false;
let noticeTimer;
const storageKey = 'moesource-api:' + location.pathname;

function setupOrigin() {
  if (!catalog.pages) {
    catalog.apiOrigin ||= location.origin;
    return;
  }
  const input = byId('origin-url');
  const note = byId('api-note');
  const clear = byId('clear-api');
  let saved;
  try { saved = localStorage.getItem(storageKey); } catch {}
  catalog.apiOrigin = saved || catalog.apiOrigin;
  clear.hidden = !saved;
  input.value = catalog.apiOrigin;
  note.textContent = catalog.apiOrigin
    ? '音乐接口、视频、听书和番剧代理将使用以上地址，连接前请确认它是你自己的服务。'
    : '这是静态订阅页。音乐接口、视频、听书和番剧代理需要连接你的 Worker。也可以部署后直接打开 Worker 首页。';
  clear.onclick = () => {
    try { localStorage.removeItem(storageKey); location.reload(); }
    catch { note.textContent = '浏览器不允许修改本地存储。'; }
  };
  byId('connect-api').onsubmit = async e => {
    e.preventDefault();
    const button = byId('set-api');
    button.disabled = true;
    try {
      const url = new URL(input.value.trim());
      if (url.protocol !== 'https:' || url.username || url.password || url.port ||
          !/^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/i.test(url.hostname)) {
        note.textContent = '请输入自己的 HTTPS workers.dev 地址。';
        return;
      }
      note.textContent = '正在检查 Worker…';
      const r = await fetch(url.origin + '/health', { redirect:'error', credentials:'omit', signal:AbortSignal.timeout(10000) });
      const data = await r.json();
      if (!r.ok || !data.ok || !data.music || typeof data.video !== 'number') throw new Error();
      localStorage.setItem(storageKey, url.origin);
      location.reload();
    } catch { note.textContent = '连接失败，请检查 Worker 地址和网络。当前设置未变。'; }
    finally { button.disabled = false; }
  };
}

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
    await navigator.clipboard.writeText(link.href ?? link.textContent);
  } catch {
    const selection = window.getSelection();
    selection.selectAllChildren(link);
    try {
      if (!document.execCommand('copy')) throw new Error();
      selection.removeAllRanges();
    } catch {
      notify('已选中链接，请手动复制');
      return;
    }
  }
  notify(label + '已复制');
}

async function manage(row) {
  try {
    const { openManager } = await import('./manage.js');
    const items = catalog.items.filter(item => (item.kind === 'listen') === listening);
    await openManager({...catalog,items}, row, listening);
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
  if (kind === 'listen' && !catalog.apiOrigin) {
    link.textContent = '请先连接自己的 Worker';
    feed.querySelector('button').disabled = true;
    return feed;
  }
  link.href = kind === 'listen' ? new URL('/listen/index.json',catalog.apiOrigin).href : localURL(catalog.feeds[kind]);
  link.textContent = link.href;
  const copy = feed.querySelector('button');
  copy.setAttribute('aria-label', '复制订阅地址（' + label + '）');
  copy.addEventListener('click', () => copyAddress(link, label + '订阅地址'));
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
  edit.hidden = !catalog.repo;
  edit.setAttribute('aria-label', '编辑 ' + item.name);
  edit.addEventListener('click', () => manage(item));
  return row;
}

function renderList() {
  const text = query.value.trim().toLowerCase();
  const items = catalog.items.filter(item =>
    (item.kind === 'listen') === listening &&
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

const sections = Array.from(byId('sections').querySelectorAll('a'));
const titles = { listen: '听书', music: '音乐接口', video: '视频接口', bangumi: '番剧代理', reading: '源订阅' };
const mount = {
  music: () => import('./music.js').then(m => m.mountMusic(catalog, copyAddress)),
  video: () => import('./video.js').then(m => m.mountVideo(byId('video-page'), catalog)),
  bangumi: () => import('./bangumi.js').then(m => m.mountBangumi(catalog, copyAddress)),
};
const mounted = {};

function route() {
  const page = sections.find(a => a.hash === location.hash)?.hash.slice(1) || 'reading';
  document.title = titles[page] + ' · MoeSource';
  for (const link of sections) {
    const name = link.hash.slice(1);
    const section = byId(name + '-page');
    if (page === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
    section.hidden = !catalog || page !== name;
    if (section.hidden) section.querySelectorAll('audio, video').forEach(player => player.pause());
  }
  const library = page === 'reading' || page === 'listen';
  byId('manage').hidden = !library || !catalog?.repo;
  byId('connect-api').hidden = !catalog?.pages || page === 'reading';
  if (!catalog) return;
  if (library) {
    if (listening !== (page === 'listen')) {
      listening = page === 'listen';
      query.value = '';
      filter = 'all';
    }
    byId(page + '-page').append(byId('library'));
    byId('filters').hidden = listening;
    renderList();
    return;
  }
  if (mounted[page]) return;
  const target = byId(page + '-page');
  mounted[page] = mount[page]().catch(() => {
    const error = document.createElement('p');
    error.setAttribute('role', 'alert');
    error.textContent = '页面加载失败，请刷新后重试。';
    target.replaceChildren(error);
  });
}

async function load() {
  byId('load-error').hidden = true;
  byId('loading').hidden = false;
  try {
    const response = await fetch('./catalog.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    catalog = await response.json();
    setupOrigin();
    if (catalog.repo) document.querySelector('.repo').href = 'https://github.com/' + catalog.repo;
    byId('feeds').replaceChildren(...['novel','comic'].map(makeFeed));
    byId('listen-feed').replaceChildren(makeFeed('listen'));
    if (catalog.apiOrigin) mountListenRoutes(catalog);
    byId('manage').disabled = false;
    byId('library').hidden = false;
    route();
  } catch {
    catalog = undefined;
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
window.addEventListener('hashchange', route);
route();
load();
