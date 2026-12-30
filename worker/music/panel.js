// Sent only after the music page password has been checked.
export const panel = `<form id="music-form">
  <img src="./music.svg" width="232" height="150" alt="">
  <h2 lang="en">Meting API</h2>
  <div class="music-fields">
    <label>音乐平台
      <select name="server" id="music-server">
        <option value="netease">网易云音乐</option>
        <option value="tencent">QQ 音乐</option>
        <option value="kugou">酷狗音乐</option>
        <option value="baidu">百度音乐</option>
        <option value="kuwo">酷我音乐</option>
      </select>
    </label>
    <label>查询类型
      <select name="type" id="music-type">
        <option value="song">单曲</option>
        <option value="playlist">歌单</option>
        <option value="album">专辑</option>
        <option value="artist">歌手</option>
        <option value="search">搜索</option>
      </select>
    </label>
    <label><span id="music-id-label">单曲 ID</span>
      <input name="id" id="music-id" type="text" placeholder="输入单曲 ID" required autocomplete="off" spellcheck="false" aria-describedby="music-url">
    </label>
  </div>
  <div class="music-controls">
    <div class="music-address">
      <svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">
        <path d="m10 7 2.6-2.6a5 5 0 0 1 7 7L17 14m-3 3-2.6 2.6a5 5 0 0 1-7-7L7 10m1 6 8-8"/>
      </svg>
      <a id="music-url" target="_blank" rel="noreferrer">输入 ID 后生成接口链接</a>
    </div>
    <button id="music-copy" type="button" disabled>
      <svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H4a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2h10a1 1 0 0 1 1 1v1"/>
      </svg>复制链接
    </button>
    <button id="music-test" type="submit" disabled>
      <svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 4 20 12 5 20Z"/>
      </svg>测试接口
    </button>
  </div>
</form>
<div class="music-heading">
  <h2>歌曲列表</h2>
  <span id="music-count"></span>
</div>
<p id="music-status" role="status">点击「测试接口」获取歌曲，再使用播放器试听。</p>
<ol id="music-results"></ol>
<button id="music-more" type="button" hidden>显示更多歌曲</button>`
