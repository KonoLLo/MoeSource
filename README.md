<p align="center"><img src="web/mark.svg" width="62" alt=""></p>
<h1 align="center">MoeSource</h1>
<p align="center">音乐接口、视频源检测与转发、小说和漫画订阅</p>
<p align="center">
  <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/KonoLLo/MoeSource"><img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare"></a>
</p>
<p align="center"><a href="https://konollo.github.io/MoeSource/#music">音乐</a>　·　<a href="https://konollo.github.io/MoeSource/#video">视频</a>　·　<a href="https://konollo.github.io/MoeSource/#reading">小说与漫画</a>　·　<a href="https://github.com/KonoLLo/MoeSource/actions/workflows/pages.yml">发布记录</a></p>

## 部署到 Cloudflare Workers

1. 登录要部署的 Cloudflare 账号，点击上方 **Deploy to Cloudflare**。授权 GitHub，在自己的账号下选择一个尚未占用的仓库名。Worker 名称默认是 `moesource`。
2. 在部署表单里分别设置三个不同的 Secret。`ACCESS_TOKEN` 是视频代理令牌，`METING_TOKEN` 用于音乐播放、封面和歌词链接签名，`METING_PASSWORD` 是打开音乐工具页时输入的口令。前两个用随机密钥，三个值都不要写进仓库。
3. 确认项目根目录是仓库根目录，构建命令为 `npm run build`，部署命令为 `npm run deploy` 或 `npx wrangler deploy`。部署完成后，直接访问分配给你的 `workers.dev` 地址。网页、订阅和 API 都在这个 Worker 上，无需额外开通 GitHub Pages、KV、D1 或 R2。

若向导未提示填写密钥，在 Worker 的「设置 → 变量和机密」中以 Secret 类型补充。未设置 `ACCESS_TOKEN` 时，直连订阅可用，视频转发保持关闭。打开 `/health`，确认 `ok` 和 `proxy` 均为 `true`。若 `METING_PASSWORD` 为空或与任一令牌相同，音乐工具页会保持锁定。

部署后改动自己的仓库，Workers Builds 会跟随连接的生产分支发布。网页右上角的 GitHub 链接应指向自己的仓库。若构建环境无法识别仓库地址，可在**构建变量**中设置 `MOESOURCE_REPOSITORY`，值为 `用户名/仓库名`。

项目的 [GitHub Pages 入口](https://konollo.github.io/MoeSource/)可直接使用公开订阅。在静态入口测试音乐或视频转发时，先填入自己的 Worker 地址并连接。地址仅保存在当前浏览器，也可以直接打开自己部署的 Worker 首页。

## 音乐和视频

| 用途 | 相对于 Worker 首页的路径 | 说明 |
|---|---|---|
| 音乐 | `/api?server=netease&type=song&id=347230` | 兼容 Meting，`/music` 也可用 |
| 普通视频源 | [`/video/standard.json`](https://konollo.github.io/MoeSource/video/standard.json) | 排除停用和成人分级来源 |
| 精简视频源 | [`/video/lite.json`](https://konollo.github.io/MoeSource/video/lite.json) | 排除停用的源，保留成人分级来源 |
| 完整视频源 | [`/video/full.json`](https://konollo.github.io/MoeSource/video/full.json) | 原始配置，包含停用和成人分级来源 |
| 代理订阅 | `/tv?source=standard&format=1&token=你的令牌` | 建议在视频页生成和复制，切勿公开带令牌的链接 |

打开「音乐」，确认显示的是自己的 Worker 域名，输入 `METING_PASSWORD` 解锁。刷新页面、点击「退出并锁定」或解锁满一小时后，需要重新输入口令。

选择平台、查询类型，填入歌曲、歌单、专辑、歌手 ID 或搜索词，点「测试接口」。歌曲列表可试听，也可打开封面和歌词。支持 `netease`、`tencent`、`kugou`、`baidu`、`kuwo` 五种平台参数。上游的地区、登录及播放权限会影响结果。

> [!WARNING]
> **口令只锁音乐工具页。** 博客播放器仍可直接调用公开的 `/api` 和 `/music`，链接里无需填写口令。其他访客也能通过这两个接口请求歌曲和播放链接。如果配置了会员 Cookie，访客可能借用你的会员权益。

自用实例可在 Worker 的「设置 → 变量和机密」中添加 [Secret](https://developers.cloudflare.com/workers/configuration/secrets/)。网易云用 `METING_COOKIE_NETEASE`，QQ 音乐用 `METING_COOKIE_TENCENT`。值填该平台的 Cookie 字符串，不带 `Cookie:` 前缀。各平台独立配置，过期后要手动更新。不要将 Cookie 填入页面的代理令牌框、分享链接或 GitHub 仓库。会员登录也不能保证每首歌都能完整播放。

**视频。** 选择订阅范围后，可直接复制 JSON 或 Base58 地址。填入自己的 `ACCESS_TOKEN` 再点「检测当前列表」，浏览器会比较直连与代理返回的影片列表。「智能分流」优先直连，仅在直连失败而代理成功时建议转发。每个源也能单独指定连接方式。检测只在点击时运行，分流选择保存在本机。改完选择请重新复制订阅链接。

视频配置位于 [sources/video.json](sources/video.json)。`format=0/1/2/3` 分别对应直连 JSON、代理 JSON、直连 Base58 和代理 Base58。旧式 `/?format=…` 与 `/?url=…` 仍可使用。代理只允许配置中列出的接口路径，拒绝上游重定向，不转发视频流。静态订阅的 `.json` 换成 `.txt` 即为 Base58。

## 使用订阅

在[订阅页](https://konollo.github.io/MoeSource/)复制地址，粘贴到客户端对应的订阅栏。也可以搜索名称、筛选类型，下载单个文件。

| 类型 | 订阅地址 | 内容 |
|---|---|---|
| 小说 | `https://konollo.github.io/MoeSource/novel/index.json` | 阅读格式的书源对象数组 |
| 漫画 | `https://konollo.github.io/MoeSource/comic/index.json` | Venera 配置列表和同目录下的相对脚本路径 |

在 MoeBLog 后台打开「媒体资源」，选择「小说源」或「漫画源」，进入「订阅管理」。添加对应地址后点「检查更新」，核对差异再选择要应用的源。只想导入一次时，小说可以下载合集，漫画可以使用「订阅导入」。

订阅会分发第三方规则和脚本。请先检查内容，再决定是否让阅读客户端运行它们。此项目不托管书籍正文、漫画图片或个人阅读记录。

## 维护源文件

### 在网页上改

1. 点右上角「管理源」新增，或从清单点「编辑」。可以上传文件，也可以直接编辑内容。
2. 点击「检查并预览」，确认文件和目标分支。删除也有单独的确认步骤。
3. 使用仅授权本仓库、具有 `Contents: Read and write` 权限的 [GitHub 细粒度令牌](https://github.com/settings/personal-access-tokens/new)提交。令牌只用于当前请求，直接发送到 GitHub，不写入本地存储。也可以点「在 GitHub 管理」，用已登录的 GitHub 账户修改仓库。
4. 等自己的 Worker 构建完成，再刷新订阅。遇到文件冲突时先核对最新版本。

公开仓库中的所有文件及历史提交均可下载。请勿上传个人 Cookie、密码、令牌、私有接口密钥或包含个人信息的备份。

### 直接改仓库

| 目录 | 文件要求 | 更新时保留 |
|---|---|---|
| [sources/novel](sources/novel) | 每个 UTF-8 `.json` 放一个书源对象，含名称、地址和阅读规则 | `bookSourceUrl`，包括末尾的斜杠 |
| [sources/comic](sources/comic) | 每个 UTF-8 `.js` 放一个继承 `ComicSource` 的顶层类，使用字符串字段 `key`、`name`、`version` | 保留 `key`，替换内容时同步更新 `version` |

在对应目录中添加、替换或删除文件，提交至 `main` 即可。文件名可以自选，每个文件最多 1.5 MB。无需修改清单，也无需提交 `dist/`。删除后，新订阅不再列出该项，已经导入到客户端的副本仍会保留。

- 首次收录的部分漫画源沿用 MoeBLog 手动导入时的标识，映射保存在 [lib/source.js](lib/source.js)。后续新增漫画源默认使用脚本中的 `key`。
- 拷贝漫画保留本站调整过的版本。构建只读取仓库里的文件，不会下载原作者的新版本覆盖本地修改。
- 小说源编辑器在载入、粘贴或上传 JSON 时自动缩进，也可点击「格式化 JSON」。网页提交的小说源、下载文件和订阅合集均采用两空格缩进。`enabled` 按原文件保留。漫画脚本保持原文，编辑器会自动折行。
- 漫画脚本的下载路径带内容摘要，请收藏订阅列表地址。清单引用的文件应与当前发布版本一起使用。
- GitHub Actions 会检查规则结构、重复标识、漫画语法及文件大小，通过后发布至 GitHub Pages。发布失败可查看日志，必要时撤销对应提交。构建不会执行仓库中的书源脚本。

## 本地预览

使用 Node.js 22 或更高版本，在仓库根目录运行

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run preview
```

浏览器打开 [本地订阅页](http://127.0.0.1:4175/MoeSource/)。要同时测试 API，复制 `.dev.vars.example` 为 `.dev.vars`，填入自己的本地测试值，运行 `npm run dev:api`。网页提交操作会写到真实仓库。

源文件的版权和原有声明归各自作者所有，使用前请核对相应的许可和源站要求。
