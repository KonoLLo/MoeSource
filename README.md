<p align="center"><img src="web/mark.svg" width="62" alt=""></p>
<h1 align="center">MoeSource</h1>
<p align="center">Meting 音乐接口 · 视频源检测与转发 · Bangumi 番剧代理 · 小说和漫画订阅</p>
<p align="center">
  <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/KonoLLo/MoeSource"><img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare"></a>
</p>
<p align="center"><a href="#worker-变量怎么填">Worker 变量怎么填</a>　·　<a href="https://konollo.github.io/MoeSource/#music">音乐</a>　·　<a href="https://konollo.github.io/MoeSource/#video">视频</a>　·　<a href="https://konollo.github.io/MoeSource/#bangumi">番剧</a>　·　<a href="https://konollo.github.io/MoeSource/#reading">小说与漫画</a></p>

## 直接订阅

只想导入源，复制下面的链接就能用。音乐、视频转发和番剧代理需要[部署自己的 Worker](#部署到-cloudflare)。

| 订阅 | 地址 | 说明 |
| --- | --- | --- |
| 小说 | [阅读书源](https://konollo.github.io/MoeSource/novel/index.json) | 一个 JSON 合集 |
| 漫画 | [Venera 漫画源](https://konollo.github.io/MoeSource/comic/index.json) | 订阅清单，客户端按需下载脚本 |
| 普通视频源 | [standard.json](https://konollo.github.io/MoeSource/video/standard.json) | 排除成人和停用源 |
| 精简视频源 | [lite.json](https://konollo.github.io/MoeSource/video/lite.json) | 仅排除停用源，含成人内容 |
| 完整视频源 | [full.json](https://konollo.github.io/MoeSource/video/full.json) | 仓库中的全部源 |

**导入 MoeBLog** 时，进入「后台 → 媒体资源」，选小说源、漫画源或视频源，点「订阅管理 → 添加订阅」。填写名称和完整的 JSON 地址，保存后点「检查更新」，勾选需要的源再确认导入。只想下载一个书源，可以在[源清单](https://konollo.github.io/MoeSource/#reading)里搜索名称，点「下载」。

## 部署到 Cloudflare

1. 点击上方 **Deploy to Cloudflare**，授权 GitHub，选择自己的仓库名。构建命令用 `npm run build`，部署命令用 `npm run deploy`。无需创建 KV、D1 或 R2。
2. 在[一键部署向导](https://developers.cloudflare.com/workers/platform/deploy-buttons/)里填写下方三个常用变量。若向导未显示，或以后要补充 Cookie，进入「Workers 和 Pages → 你的 Worker → 设置 → 变量和机密 → 添加」，类型选 [Secret](https://developers.cloudflare.com/workers/configuration/secrets/)，填好名称和值后点「部署」。
3. 打开分配给你的 `workers.dev` 地址即可使用。也可以在上方的在线工具里填入自己的 Worker 根地址，点「连接」。

## Worker 变量怎么填

**首次部署建议填三个互不相同的 Secret。** 这些值自己生成，无需向 Cloudflare 或音乐平台申请。只用小说、漫画、视频直连或 Bangumi 代理时，服务运行不依赖这三个变量。

| 变量名 | 用途 | 值怎么填 | 不填会怎样 |
| --- | --- | --- | --- |
| `ACCESS_TOKEN` | 验证视频代理请求 | 用密码管理器生成一串随机英文字母和数字，建议 32 位以上。在「视频 → 代理令牌」填同一个值 | 视频仍可直连，代理检测和转发不可用 |
| `METING_TOKEN` | 给歌曲播放、封面和歌词链接签名 | 单独生成另一串随机值，只保存在 Worker 中。博客播放器不用填 | 音乐接口仍可用，但会使用公开的默认签名值，建议更换 |
| `METING_PASSWORD` | 解锁「音乐」工具页 | 自设一个独立口令，最多 256 个字符。不能与两个令牌中的任一个相同 | 工具页保持锁定，公开音乐 API 仍可用 |

例如，只想在博客播放网易云歌单，建议设置 `METING_TOKEN`。需要在网页上选歌、试听和复制链接，再设 `METING_PASSWORD`。视频代理用的 `ACCESS_TOKEN` 与音乐无关。

### 音乐平台变量（按需添加）

下面五个 Secret 用于让 Worker 在请求对应音乐平台时带上你的登录 Cookie。只配置用到的平台即可，其余平台不会借用这个登录状态。

| 变量名 | 填哪个平台的 Cookie | 接口参数 `server` |
| --- | --- | --- |
| `METING_COOKIE_NETEASE` | 网易云音乐 | `netease` |
| `METING_COOKIE_TENCENT` | QQ 音乐 | `tencent` |
| `METING_COOKIE_KUGOU` | 酷狗音乐 | `kugou` |
| `METING_COOKIE_KUWO` | 酷我音乐 | `kuwo` |
| `METING_COOKIE_BAIDU` | 百度音乐 | `baidu` |

> [!WARNING]
> `METING_PASSWORD` 只锁音乐页面，`/api` 和 `/music` 仍然公开。设置会员 Cookie 后，访客也可能通过接口使用你的会员权益。公开实例建议不填 Cookie。自用时见下方[配置步骤](#配置会员-cookie)。

**`METING_NETEASE_REAL_IP` 通常留空。** 只有需要为网易云请求指定 `X-Real-IP` 请求头时才填一个 IP 地址。它不会改变 Worker 的实际出口 IP，也不影响其他平台。

**检查配置**　打开自己的 Worker 地址加 `/health`。返回 `"proxy": true` 表示已配置视频代理令牌。音乐口令要到「音乐」页实际解锁，会员权限要通过试听验证。

<details>
<summary>构建和 GitHub Pages 变量（普通 Worker 部署可跳过）</summary>

以下设置用于生成前端文件，不放在 Worker 的「变量和机密」里。域名和仓库名会出现在公开页面中，不要在这里填令牌或 Cookie。

| 名称 | 设置位置与用途 |
| --- | --- |
| `MOESOURCE_REPOSITORY` | 构建变量。网页找不到自己的 GitHub 仓库时，填 `用户名/仓库名`，然后重新构建 |
| `MEDIA_API_ORIGIN` | 构建变量。前端与 API 分开部署时，填 Worker 根地址，如 `https://moesource.example.workers.dev`。GitHub Pages 使用同名仓库变量。部署在同一个 Worker 时留空 |
| `ENABLE_PAGES` | GitHub Actions 仓库变量。自己的副本需要额外发布 GitHub Pages 时设为 `true`，并在仓库 Pages 设置中选择 GitHub Actions |
| `MOESOURCE_PAGES` | Pages 工作流自动设为 `true`，用于显示「我的 Worker」连接栏。正常部署无需手填 |

`ASSETS` 由 `wrangler.jsonc` 自动绑定。网页「管理源」提交时使用的 GitHub 细粒度令牌只在确认提交时输入，无需配到 Worker。

</details>

## 音乐与会员 Cookie

打开「音乐」，输入 `METING_PASSWORD`。选择「网易云音乐 → 单曲」，填 `347230`，点「测试接口」试听。也可以选歌单、专辑、歌手并填对应 ID，或选「搜索」输入歌名。点「复制链接」得到单曲地址，示例如下。

```text
https://moesource.example.workers.dev/api?server=netease&type=song&id=347230
```

**接入 MoeBLog** 时，在「后台 → 服务与扩展 → 扩展服务 → 音乐播放器」的 Meting API 一栏填自己的 Worker 根地址加 `/api`。再选平台、类型并填 ID。例如播放网易云歌单，类型选「歌单」，ID 填歌单网址中的数字。链接里写死的参数会优先于后台选项。

### 配置会员 Cookie

1. 登录自己的音乐平台网页版，在浏览器开发者工具的「网络」中找到该平台的歌曲请求，查看请求标头中的 `Cookie`。
2. 在 Worker 中添加对应的 Secret，只粘贴 `Cookie` 右侧的一整行值，保留分号。例如网易云的格式是 `MUSIC_U=示例值; __csrf=示例值`。不要带 `Cookie:` 前缀，也不要把值放进链接、博客设置或仓库。
3. 部署后用同一首原本只能试听的歌测试，确认能否播放到试听片段之后。Cookie 过期时更新同名 Secret。能否完整播放仍取决于账号权限、地区和平台接口。

## 视频检测与转发

1. 打开「视频」，选择订阅范围和输出格式。MoeBLog 选 **JSON**，需要 Base58 的客户端选 **Base58**。
2. 先试「直连」。有源无法访问时，填入 `ACCESS_TOKEN`，点「检测当前列表」或单个源旁的「检测」，比较直连和代理结果。
3. 选「智能分流」，自动模式下只有直连失败、代理成功的源才走 Worker。也能逐个指定直连或代理，或选择「全部代理」。
4. 点「复制订阅地址」导入客户端。分流选择保存在当前浏览器，调整后要重新复制。**带令牌的地址只供自己使用。**

检测只检查源能否返回影片列表。Worker 转发视频接口请求，视频流仍由播放器直接加载。

## Bangumi 番剧代理

打开「番剧」，点「测试日历」查看一周放送数量。输入条目 ID（例如 `12`）点「查询」，可以同时检查条目详情和封面。

点「复制地址」，得到类似 `https://moesource.example.workers.dev/bangumi` 的基址。把示例中的域名换成自己的，末尾保留 `/bangumi`，无需追加 `/calendar`。

- **MoeBLog** 在「扩展服务 → 番剧时刻表」把基址填入「Bangumi 接口地址」。需要转发封面时，「番剧封面代理」也填同一个地址。
- **MoonTVPlus** 在「动漫数据源配置」选择「自定义 Base URL」，把基址填入「Bangumi Base URL」。需要时也填入「Bangumi 图片 Base URL」。

<details>
<summary>手动调用 Bangumi 接口</summary>

以下路径均相对于自己的 Worker 根地址。

| 请求 | 用途 |
| --- | --- |
| `GET /bangumi/calendar` | 一周放送日历 |
| `GET /bangumi/v0/subjects/12` | 条目详情 |
| `GET /bangumi/https://lain.bgm.tv/…` | 在基址后拼接完整的 Bangumi 封面网址 |
| `POST /bangumi/v0/search/subjects` | 发送 JSON 请求体 `{"keyword":"星际牛仔"}` 搜索条目 |

只转发公开数据，不转发账号 Cookie 或登录令牌。日历、条目详情和图片的边缘缓存时间分别设为 30 分钟、6 小时和 30 天。搜索请求不缓存。

</details>

## 维护自己的源

在自己部署的页面打开「小说与漫画 → 管理源」，上传或粘贴单个文件。修改和删除已有源时，点清单里的「编辑」。预览后使用只授权该仓库、具有 [Contents 读写权限](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents)的 [GitHub 细粒度令牌](https://github.com/settings/personal-access-tokens/new)确认提交。

也可以直接改仓库里的 [小说 JSON](sources/novel)、[漫画 JS](sources/comic) 或 [视频配置](sources/video.json)。更新漫画时保留 `key` 并递增 `version`。提交到 `main` 并构建成功后，在客户端刷新**自己部署的订阅地址**即可。

源文件版权归各自作者所有，使用前请核对授权。
