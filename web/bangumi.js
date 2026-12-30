const field = name => document.getElementById('bgm-' + name);
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

async function query(url) {
  const response = await fetch(url, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

function coverURL(images, base) {
  for (const size of ['common', 'medium', 'large', 'small', 'grid']) {
    const raw = images?.[size];
    if (typeof raw !== 'string') continue;
    let url;
    try { url = new URL(raw); } catch { continue; }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.port || url.hash || url.searchParams.has('url')) continue;
    if (!/(^|\.)(bgm\.tv|bangumi\.tv)$/.test(url.hostname) && url.hostname !== 'chii.in') continue;
    url.protocol = 'https:';
    return base + '/' + url.href;
  }
}

async function checkCalendar(base) {
  const status = field('calendar-status');
  const list = field('week');
  field('calendar').disabled = true;
  list.replaceChildren();
  status.textContent = '正在获取放送日历…';
  try {
    const days = await query(base + '/calendar');
    if (!Array.isArray(days) || !days.length || days.length > 7) throw new Error();
    let total = 0;
    const items = days.map((day, index) => {
      if (!Array.isArray(day?.items)) throw new Error();
      const li = document.createElement('li');
      const number = document.createElement('strong');
      number.textContent = day.items.length;
      total += day.items.length;
      li.append(weekdays[day.weekday?.id - 1] || weekdays[index], number);
      return li;
    });
    status.textContent = '日历连接正常，共 ' + days.length + ' 天，' + total + ' 条放送记录。';
    list.replaceChildren(...items);
  } catch {
    status.textContent = '未能获取放送日历，请检查 Worker 和网络后重试。';
  } finally {
    field('calendar').disabled = false;
  }
}

function showSubject(data, base) {
  const title = [data?.name_cn, data?.name].find(s => typeof s === 'string' && s.trim());
  if (!title) throw new Error();
  field('title').textContent = title;
  const details = [];
  if (typeof data.date === 'string' && data.date) details.push(data.date);
  if (Number.isInteger(data.eps) && data.eps > 0) details.push(data.eps + ' 集');
  if (Number.isFinite(data.rating?.score) && data.rating.score > 0) details.push('评分 ' + data.rating.score);
  field('meta').textContent = details.join(' · ');
  field('subject').hidden = false;

  const cover = field('cover');
  const imageStatus = field('image-status');
  const src = coverURL(data.images, base);
  if (!src) {
    imageStatus.textContent = '该条目暂无可预览的 Bangumi 封面。';
    return;
  }
  imageStatus.textContent = '正在加载代理封面…';
  cover.onload = () => {
    cover.hidden = false;
    imageStatus.textContent = '代理封面已加载';
  };
  cover.onerror = () => { imageStatus.textContent = '代理封面加载失败，请稍后重试。'; };
  cover.src = src;
}

export function mountBangumi(catalog, copyAddress) {
  if (!catalog.apiOrigin) return;
  const base = new URL('/bangumi', catalog.apiOrigin).href;
  field('base').textContent = base;
  field('copy').disabled = false;
  field('copy').onclick = () => copyAddress(field('base'), 'Bangumi 代理地址');
  field('calendar').disabled = false;
  field('calendar').onclick = () => checkCalendar(base);

  const input = field('id');
  const search = field('search');
  const status = field('subject-status');
  const hint = status.textContent;
  const cover = field('cover');
  input.disabled = search.disabled = false;
  function resetSubject() {
    status.textContent = hint;
    field('subject').hidden = true;
    cover.hidden = true;
    cover.onload = cover.onerror = null;
    cover.removeAttribute('src');
  }
  input.oninput = resetSubject;
  field('form').onsubmit = async event => {
    event.preventDefault();
    if (search.disabled) return;
    const id = input.value.trim();
    resetSubject();
    if (!/^[1-9]\d*$/.test(id)) {
      status.textContent = '请输入正整数条目 ID。';
      input.focus();
      return;
    }
    status.textContent = '正在查询条目…';
    input.readOnly = search.disabled = true;
    try {
      const data = await query(base + '/v0/subjects/' + id);
      showSubject(data, base);
      status.textContent = '已获取条目 #' + id;
    } catch (error) {
      status.textContent = error.message === 'HTTP 404'
        ? '未找到条目，请检查 ID 或 Worker 地址。' : '查询失败，请检查网络后重试。';
    } finally {
      input.readOnly = search.disabled = false;
    }
  };
}
