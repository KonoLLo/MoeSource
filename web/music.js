const byId = id => document.getElementById(id);

function resource(value, base) {
  if (typeof value !== 'string' || !value.trim()) return;
  try {
    const url = new URL(value, base);
    if (url.origin === new URL(base).origin && ['http:', 'https:'].includes(url.protocol)) return url.href;
  } catch {
    // Ignore an invalid track field without hiding the rest of the playlist.
  }
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function trackRow(track, base) {
  const row = document.createElement('li');
  const info = document.createElement('div');
  const name = track.name || '未知曲名';
  const artist = track.author || track.artist || '未知歌手';
  info.append(element('strong', name), element('span', Array.isArray(artist) ? artist.join(' / ') : artist));
  row.append(info);

  const src = resource(track.url, base);
  if (src) {
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.preload = 'none';
    audio.setAttribute('aria-label', '试听 ' + name);
    audio.addEventListener('error', () => {
      audio.replaceWith(element('span', '音频暂时无法播放，请尝试其他歌曲。'));
    });
    audio.src = src;
    row.append(audio);
  } else {
    row.append(element('span', '暂无试听音频'));
  }

  const links = document.createElement('div');
  for (const [field, label] of [['pic', '封面'], ['lrc', '歌词']]) {
    const href = resource(track[field], base);
    if (!href) continue;
    const link = element('a', label);
    link.href = href;
    link.target = '_blank';
    link.rel = 'noreferrer';
    links.append(link);
  }
  row.append(links);
  return row;
}

export function mountMusic(catalog, copyAddress) {
  const gate = byId('music-unlock');
  const submit = byId('music-login');
  const pass = byId('music-pass');
  const message = byId('music-feedback');
  const lock = byId('music-lock');
  const panel = byId('music-content');
  if (!catalog.apiOrigin) {
    byId('music-service').textContent = '请先在上方连接自己的 Worker，再解锁音乐页面。';
    pass.disabled = submit.disabled = true;
    return;
  }
  const service = new URL(catalog.apiOrigin);
  byId('music-service').textContent = service.host;
  let clear, expiry, pending;
  const reset = (reason = '') => {
    pending?.abort();
    pending = undefined;
    clearTimeout(expiry);
    clear?.();
    clear = undefined;
    panel.replaceChildren();
    panel.hidden = lock.hidden = true;
    gate.hidden = false;
    submit.disabled = pass.disabled = false;
    pass.value = '';
    message.dataset.error = 'false';
    message.textContent = reason || '仅解锁当前页面，刷新后需要重新输入。';
  };
  lock.onclick = () => { reset('音乐页面已锁定。'); pass.focus(); };
  window.addEventListener('pagehide', () => reset());
  gate.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || !pass.value || gate.hidden) return;
    const controller = new AbortController();
    pending = controller;
    const timeout = setTimeout(() => controller.abort(), 12000);
    pass.disabled = submit.disabled = true;
    message.dataset.error = 'false';
    message.textContent = '正在验证…';
    try {
      const task = fetch(new URL('/music/unlock', service), {
        method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
        referrerPolicy: 'no-referrer', signal: controller.signal,
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ password: pass.value })
      });
      pass.value = '';
      const response = await task;
      if (response.status === 401) throw new Error('口令不正确，请重新输入。');
      if (response.status === 503) throw new Error('请在 Worker 中设置独立的 METING_PASSWORD。');
      if (!response.ok) throw new Error('无法验证，请确认 Worker 已部署最新版本。');
      const data = await response.json();
      // The Pages frontend can connect to a different origin. Only render the exact
      // panel from this build, never arbitrary markup supplied by a remote host.
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data.panel));
      if (Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('') !== catalog.musicPanelHash)
        throw new Error('页面版本不一致，请打开该 Worker 的首页。');
      if (pending !== controller) return;
      panel.innerHTML = data.panel;
      clear = activateMusic(catalog, copyAddress);
      gate.hidden = true;
      panel.hidden = lock.hidden = false;
      expiry = setTimeout(() => reset('已自动锁定，请重新输入口令。'), 3600000);
      if (!byId('music-page').hidden) byId('music-id').focus();
    } catch (e) {
      if (pending !== controller) return;
      message.dataset.error = 'true';
      message.textContent = e.constructor === Error ? e.message : '暂时无法验证，请检查 Worker 和网络。';
    } finally {
      clearTimeout(timeout);
      if (pending === controller) {
        pending = undefined;
        pass.disabled = submit.disabled = false;
        if (!gate.hidden && !byId('music-page').hidden) pass.focus();
      }
    }
  });
  reset();
}

function activateMusic(catalog, copyAddress) {
  const form = byId('music-form');
  const server = byId('music-server');
  const type = byId('music-type');
  const input = byId('music-id');
  const link = byId('music-url');
  const copy = byId('music-copy');
  const test = byId('music-test');
  const status = byId('music-status');
  const hint = status.textContent;
  const count = byId('music-count');
  const results = byId('music-results');
  const more = byId('music-more');
  let request;
  let tracks = [];
  let playing;

  function clearResults() {
    request?.abort();
    request = undefined;
    playing?.pause();
    playing = undefined;
    tracks = [];
    results.replaceChildren();
    count.textContent = '';
    more.hidden = true;
    status.textContent = hint;
  }

  function updateLink() {
    clearResults();
    const search = type.value === 'search';
    const field = search ? '搜索关键词' : type.selectedOptions[0].text + ' ID';
    byId('music-id-label').textContent = field;
    input.placeholder = '输入' + field;
    const id = input.value.trim();
    const invalid = search ? id.length > 256 : !/^[\w-]{1,128}$/.test(id);
    input.setAttribute('aria-invalid', String(Boolean(id) && invalid));
    test.disabled = copy.disabled = !id || invalid;
    if (!id || invalid) {
      link.removeAttribute('href');
      link.textContent = !id ? input.placeholder + '，即可生成接口链接'
        : search ? '关键词不超过 256 个字符' : '请输入 128 个字符以内的 ID，只能包含英文字母、数字、下划线和短横线。';
      return;
    }
    if (!catalog.apiOrigin) {
      test.disabled = copy.disabled = true;
      link.removeAttribute('href');
      link.textContent = '请先连接自己的 Worker';
      return;
    }
    const url = new URL('/api', catalog.apiOrigin);
    url.search = new URLSearchParams({ server: server.value, type: type.value, id });
    link.href = url.href;
    link.textContent = url.href;
  }

  function showMore() {
    const start = results.childElementCount;
    results.append(...tracks.slice(start, start + 20).map(track => trackRow(track, link.href)));
    more.hidden = results.childElementCount >= tracks.length;
  }

  async function runTest(event) {
    event.preventDefault();
    if (test.disabled) return;
    clearResults();
    test.disabled = true;
    status.textContent = '正在获取歌曲…';
    const controller = new AbortController();
    request = controller;
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(link.href, { signal: controller.signal, credentials: 'omit' });
      const data = await response.json().catch(() => null);
      if (controller !== request || controller.signal.aborted) return;
      if (!response.ok || !Array.isArray(data)) {
        status.textContent = response.status === 400
          ? '查询参数无效，请检查平台、类型和输入内容。'
          : '音乐平台暂时无法提供歌曲，请切换平台或稍后重试。';
        return;
      }
      tracks = data.filter(track => track && typeof track === 'object' && !Array.isArray(track));
      count.textContent = tracks.length + ' 首';
      status.textContent = tracks.length ? '' : '没有找到歌曲，请检查输入或尝试其他平台。';
      showMore();
    } catch {
      if (controller === request) status.textContent = '接口暂时无法连接，请检查网络后重试。';
    } finally {
      clearTimeout(timer);
      if (controller === request) {
        if (controller.signal.aborted) status.textContent = '请求超时，请稍后重试。';
        request = undefined;
        test.disabled = false;
      }
    }
  }

  server.addEventListener('change', updateLink);
  type.addEventListener('change', updateLink);
  input.addEventListener('input', updateLink);
  copy.addEventListener('click', () => copyAddress(link, '音乐接口链接'));
  form.addEventListener('submit', runTest);
  more.addEventListener('click', showMore);
  results.addEventListener('play', event => {
    if (playing !== event.target) playing?.pause();
    playing = event.target;
  }, true);
  updateLink();
  return clearResults;
}
