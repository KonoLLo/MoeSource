<p align="center"><img src="web/mark.svg" width="62" alt=""></p>
<h1 align="center">MoeSource</h1>
<p align="center">Meting 音乐接口 · 视频源检测与转发 · 小说和漫画订阅</p>
<p align="center">
  <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/KonoLLo/MoeSource"><img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare"></a>
</p>
<p align="center"><a href="https://konollo.github.io/MoeSource/#music">音乐</a>　·　<a href="https://konollo.github.io/MoeSource/#video">视频</a>　·　<a href="https://konollo.github.io/MoeSource/#reading">小说与漫画</a></p>

## 公开订阅

复制链接到客户端即可使用，无需部署。

| 类型 | 订阅地址 |
| --- | --- |
| 小说 | [阅读书源](https://konollo.github.io/MoeSource/novel/index.json) |
| 漫画 | [Venera 漫画源](https://konollo.github.io/MoeSource/comic/index.json) |
| 视频 | [普通版](https://konollo.github.io/MoeSource/video/standard.json) · [精简版](https://konollo.github.io/MoeSource/video/lite.json) · [完整版](https://konollo.github.io/MoeSource/video/full.json) |

视频普通版排除成人和停用源，精简版只排除停用源。需要 Base58 时，把视频链接末尾的 `.json` 换成 `.txt`。

## 部署到 Cloudflare

使用音乐接口或视频代理时，点击上方 **Deploy to Cloudflare**。在 Worker 的「设置 → 变量和机密」中添加三个不同的 Secret，部署后打开自己的 `workers.dev` 地址。

| Secret | 用途 |
| --- | --- |
| `ACCESS_TOKEN` | 视频代理令牌 |
| `METING_TOKEN` | 音乐播放、封面和歌词链接签名 |
| `METING_PASSWORD` | 解锁 Meting 页面 |

**口令只锁页面。** `/api` 和 `/music` 仍公开，配置会员 Cookie 后，访客也可能使用你的会员权益。

## 更新源

在「小说与漫画 → 管理源」增删书源，或直接修改 [小说](sources/novel)、[漫画](sources/comic) 和 [视频](sources/video.json) 文件。提交到 `main` 后，构建成功就会更新订阅。请勿把口令、令牌或 Cookie 提交到仓库。

源文件版权归各自作者所有，使用前请核对授权。
