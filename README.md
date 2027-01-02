<div align="center">

<img src="web/mark.svg" width="104" height="104" alt="MoeSource 书本标志">

# MoeSource

**为 [MoeBlog](https://github.com/KonoLLo/MoeBLog) 提供书源订阅、听书、视频源检测、音乐和番剧日历。**

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-f48120?logo=cloudflare&logoColor=white)](wrangler.jsonc)
[![GitHub Pages](https://img.shields.io/badge/GitHub-Pages-24292f?logo=github&logoColor=white)](https://konollo.github.io/MoeSource/)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-43853d?logo=nodedotjs&logoColor=white)](package.json)
[![License](https://img.shields.io/badge/License-MITNC--1.0-9676cf)](LICENSE)

**[打开在线工具](https://konollo.github.io/MoeSource/)　·　[复制订阅](#feeds)　·　[一键部署](#deploy)　·　[变量怎么填](#settings)　·　[常见问题](#faq)**

</div>

---

想给博客加几个书源，复制[公开订阅](#feeds)就能用。想听书、播放自己的歌单、转发视频源请求或查看一周新番，可以[部署自己的 MoeSource](#deploy)。

部分功能也兼容其他软件。「阅读」可导入小说源，Venera 可订阅漫画源，MoonTVPlus 可使用 Bangumi 代理。

## 🌸 功能一览

| 想做什么 | 从哪里开始 |
| --- | --- |
| 看小说、追漫画 | [订阅源清单](#feeds)，在博客后台勾选要导入的站点。只想下载一个源，可以到[小说与漫画](https://konollo.github.io/MoeSource/#reading)搜索名称 |
| 听书 | [复制听书订阅](#listen)，在 MoeBlog 的「媒体资源 → 听书源」里启用想听的站点 |
| 给首页放一张歌单 | [配置 Meting](#music)，在博客填入音乐接口和歌单编号。已有会员账号时可选填 [Cookie](#cookie) |
| 找出能用的视频源 | [检测视频源](#video)，比较直连和代理的结果，只给需要的站点开启转发 |
| 看今天有哪些新番 | [接入 Bangumi](#bangumi)，在视频页的「番剧时刻表」查看每周放送安排 |
| 维护自己的订阅 | [管理源文件](#manage)，在网页上增删小说源、漫画源和听书源，或直接改自己的 GitHub 仓库 |

<a id="feeds"></a>

## 📚 把订阅加到 MoeBlog

下面的链接可以直接用。电脑上右键、手机上长按链接，选择「复制链接地址」。

| 复制地址 | 包含的内容 |
| --- | --- |
| [小说源](https://konollo.github.io/MoeSource/novel/index.json) | 小说源合集，可在导入前挑选站点 |
| [漫画源](https://konollo.github.io/MoeSource/comic/index.json) | 漫画源清单，包含每个源的下载地址和版本信息 |
| [视频 · 普通版](https://konollo.github.io/MoeSource/video/standard.json) | **日常推荐**。排除已标注停用和名称带 🔞 前缀的站点 |
| [视频 · 精简版](https://konollo.github.io/MoeSource/video/lite.json) | 仅排除已标注停用的站点，可能含成人内容 |
| [视频 · 完整版](https://konollo.github.io/MoeSource/video/full.json) | 保留所有站点，包括已停用和标注成人内容的站点 |

1. 打开 **MoeBlog 后台 → 媒体资源**，选择「小说源」「漫画源」或「视频源」。
2. 点 **订阅管理 → 添加订阅**，自己起个名称，粘贴复制的地址，点「保存订阅」。
3. 点 **检查更新**，勾选要导入的站点。小说和漫画点「导入或更新」，视频点「核对所选项」。
4. 核对清单后点 **确认执行**。回到源列表，确认需要的站点已经启用。

下次更新从第 3 步开始。MoeBlog 只导入支持的 JSON 视频源，遇到 XML 视频源会跳过。站点标记仅供参考，导入前请核对清单。

<a id="deploy"></a>

## 🚀 部署到 Cloudflare

一个 Worker 就能同时提供网页、订阅和接口。无需开通 D1、KV 或 R2。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/KonoLLo/MoeSource)

1. 登录 Cloudflare，点上面的按钮，按提示连接 GitHub，给项目起个名字，例如 `moesource`。
2. 如果需要填写命令，**构建命令**填 `npm run build`，**部署命令**填 `npm run deploy`。
3. 按下节添加需要的变量，也可以先部署、稍后再填。打开分配给你的网址，确认能看到「音乐」「视频」「番剧」「听书」「小说与漫画」。
4. 打开自己需要的栏目，按页面提示试一首歌、一个视频源或一次番剧日历。

> [!TIP]
> 下文用 `https://moesource.example.workers.dev` 举例。请把它替换成自己的 Worker 网址或已绑定的域名，保留开头的 `https://`。

<details>
<summary><strong>交给 Agent 部署</strong></summary>

把下面这段发给能操作 GitHub 和 Cloudflare 的助手。密码和 Cookie 请自己在 Cloudflare 后台填写。

```text
请把 https://github.com/KonoLLo/MoeSource 部署到我的 Cloudflare 账号。
先确认要使用的账号和我自己的仓库，保留现有域名、变量和机密。
使用 Node.js 22 或更高版本，运行 npm ci、npm run build 和 npx wrangler deploy --dry-run。
检查网页和订阅是否生成，保留 ASSETS 绑定，不需要创建数据库或存储桶。
核对发布目标后执行 npm run deploy。
访问首页、/health、/novel/index.json、/comic/index.json、/video/standard.json 和 /bangumi/calendar。
把实际网址、MoeBlog 需要填写的地址、已验证的功能和还需我填写的变量名发给我。
不要读取或输出密码、令牌和 Cookie。
```

</details>

<details>
<summary><strong>在电脑上安装、预览或更新</strong></summary>

准备 Node.js 22 或更高版本，在自己的仓库根目录执行。

| 命令 | 用途 |
| --- | --- |
| `npm ci` | 按仓库记录的版本安装依赖 |
| `npm run build` | 从 `sources/` 生成订阅和网页，输出到 `dist/` |
| `npm run preview` | 预览已生成的网页，默认地址为 `http://127.0.0.1:4175/MoeSource/` |
| `npm run dev:api` | 重新构建并在本机运行 Worker。需要变量时，按 [.dev.vars.example](.dev.vars.example) 在根目录新建 `.dev.vars` |
| `npx wrangler deploy --dry-run` | 本地试打包，不会发布 |
| `npm run deploy:api` | 重新构建并发布 Worker。首次使用可先运行 `npx wrangler login` |

`npm run deploy` 只发布已有的构建结果。手动更新时建议用 `npm run deploy:api`，避免发布旧的网页或订阅。

</details>

<a id="settings"></a>

## 🔑 Worker 变量怎么填

普通订阅、直连检测、公开音乐查询和番剧日历都可以不填变量。需要解锁音乐网页、启用视频或听书代理、使用会员账号时，再添加对应项。

打开 **Cloudflare → Workers 和 Pages → 你的 Worker → 设置 → 变量和机密**，点「添加」，类型选 **Secret（机密）**。名称照抄下表，值由你自己设置。保存后部署使修改生效。

| 变量名 | 填什么 | 留空时 |
| --- | --- | --- |
| `METING_PASSWORD` | 进入「音乐」页面的密码，最多 256 个字符 | 页面保持锁定，博客播放器仍能查询歌曲 |
| `METING_TOKEN` | 自己生成的随机字符串，用来核对播放、封面和歌词链接。只填在 Worker 里 | 使用公开默认值，建议改成自己的值 |
| `ACCESS_TOKEN` | 自己生成的随机字符串，视频和听书需要代理时填进「代理令牌」 | 无法生成智能分流和全部代理订阅，保留默认播放方式 |
| `METING_COOKIE_…` | 对应音乐网站的登录信息，完整变量名见[会员 Cookie](#cookie) | 按未登录状态访问音乐平台 |
| `METING_NETEASE_REAL_IP` | 通常留空。仅在需要向网易云传递指定 IP 时填写 | 不额外传递 IP，填写后也不会改变 Worker 的实际出口地址 |

建议用密码管理器分别生成两个 32 位以上的随机令牌。音乐页密码要单独设置，与任一令牌相同都会导致页面无法解锁。更换 `METING_TOKEN` 后，重新加载歌单即可获取新链接。

<a id="listen"></a>

## 🎧 在博客听书

内含听友听书、悦听吧、听书网和三个可选的音声源。默认收听无需填写密钥或音乐账号。

1. 打开自己的 MoeSource Worker，进入 **听书**，点击 **复制订阅地址**。地址形如 `https://你的域名/listen/index.json`。如果在 GitHub Pages 上操作，先连接自己的 Worker。
2. 在 MoeBlog 后台 **媒体资源 → 听书源 → 订阅管理** 点 **添加订阅**，填入名称和地址并保存。点 **检查更新**，勾选需要的源，点 **导入或更新** 并确认。回到列表可选择默认源、调整顺序或停用单个源。
3. 进入博客的 `/listen/`，在搜索框旁切换来源，点一本书选择章节。管理员登录后可以跨设备同步书架和续听进度，访客记录保存在当前浏览器里。

**管理源文件**　点听书页的「管理源」可新增模块，点清单右侧的编辑按钮可修改或删除。文件会在你部署的 Worker 中运行，请只提交已检查的代码。发布后，如果清单有变化，在 MoeBlog 的订阅管理里检查更新。已下架的源可在博客后台停用或删除。

### 听书线路怎么选

| 连接方式 | 播放方式 |
| --- | --- |
| 直连 | 继续使用原订阅。悦听吧和部分 M4A 仍由 Worker 处理。 |
| 智能分流 | 先直连，播放出错或连续等待 10 秒就换一次线路，从原进度继续。代理成功后，这台设备会记住该源的选择 24 小时。 |
| 全部代理 | 支持转发的音频都经过 MoeSource，用量会增加。 |

1. 在自己的 Worker 设置 `ACCESS_TOKEN`，已为视频设置过就沿用。更新并部署 MoeSource 和 MoeBlog。
2. 打开 **听书 → 连接方式**，选择「智能分流」。确认服务域名属于自己，再填写代理令牌。展开「逐源设置与检测」可单独指定线路，点「检测」会尝试读取第一条音轨的信息，不自动播放。
3. 点 **生成订阅地址 → 复制订阅地址**。去博客后台编辑原订阅，粘贴保存后检查更新，勾选要换线的源并确认。切换回直连时复制普通订阅并按同样步骤更新。

订阅地址包含听书转发授权，请勿公开。更换令牌后需重新生成、更新订阅。访客可使用已启用源的临时播放凭证。转发支持拖动进度，消耗 MoeSource 的请求额度，不占 KV。线路选择只影响音频，若书单都打不开，请先检查 MoeSource 域名能否访问。

### 可选音声源

三个站点均含成人内容，请按需导入。新版 MoeBlog 首次导入时将它们标为**特殊源**，可以单独选择浏览，不参与普通搜索。更新已有源时会保留你设置的分级。分级只影响搜索范围，不能代替访问限制。

| 来源 | 收听方式 |
| --- | --- |
| [ASMR MOON](https://asmrmoon.com/) | 只显示「中文音声」和「日韩音声」。按文件夹整理为专辑，选择音轨即可播放。跳过仅有播放清单的目录，不使用会员账号。 |
| [ASMR Gay](https://www.asmrgay.com/asmr/中文音声) | 仅收录「中文音声」下的公开专辑，按文件夹名称搜索。打开专辑后选择音轨播放。 |
| [ASMR.ONE](https://www.asmr.one/works) | 按作品浏览。播放时打开歌词面板，可查看与音轨同目录、同名的 VTT 或 LRC 字幕，例如 `01.mp3` 和 `01.mp3.vtt`。只加载当前音轨的字幕。 |

已订阅的用户先同步并重新部署 MoeSource，再在 MoeBlog 后台点「检查更新」。字幕和自动分级需要同时更新 MoeBlog。原站限制的目录或文件可能无法播放。

听友听书、听书网和大部分音声由浏览器直接播放。悦听吧的封面、音频以及 ASMR MOON 部分格式标注错误的 M4A 音频需要由 Worker 转发。书单、目录和字幕会短期缓存，听书功能不使用 KV。

<a id="music"></a>

## 🎵 在博客首页播放音乐

打开自己的 MoeSource，进入 **音乐**，输入 `METING_PASSWORD` 对应的密码，点「解锁」。选「网易云音乐」和「单曲」，填入 `347230`，点 **测试接口**。看到歌曲后，可以试听、查看歌词，或点「复制链接」拿到本次查询地址。

想换成歌单，打开 **MoeBlog 后台 → 扩展服务 → 站点扩展 → 音乐播放器**。

| 后台选项 | 怎么填 |
| --- | --- |
| Meting API | `https://moesource.example.workers.dev/api` |
| 平台 | 选择歌单所在的平台，例如「网易云」 |
| 类型 | 选「歌单」。只播一首时选「单曲」 |
| ID | 歌单网址中 `id=` 后面的数字。例如 `id=123456` 就填 `123456` |

保存后回到首页试听。以后换同一平台的歌单，只改 ID 即可。**博客里不用填音乐页面密码和令牌。**

<details>
<summary>已有带占位符的地址，或者想在其他播放器里用</summary>

MoeBlog 也接受下面这种写法，保留三个冒号和后面的英文单词。

```text
https://moesource.example.workers.dev/api?server=:server&type=:type&id=:id
```

其他软件如果需要完整的歌曲链接，可以在音乐页点「复制链接」。例如下面的地址会查询一首网易云歌曲。

```text
https://moesource.example.workers.dev/api?server=netease&type=song&id=347230
```

查询类型可选单曲、歌单、专辑、歌手或搜索。前四项填对应编号，搜索填歌名或歌手名。填了固定编号的链接会优先使用链接里的编号。

</details>

<a id="cookie"></a>

### 会员 Cookie 怎么填

Cookie 是音乐网站用来记住登录状态的一段文字。不使用会员账号可以跳过。

> [!WARNING]
> **音乐页密码只锁住网页。** 任何能访问 `/api` 或 `/music` 的人仍可查询歌曲，可能用到你的会员权益。公开服务建议留空。请勿把 Cookie 写进仓库、博客设置或分享链接。

| 音乐平台 | 在 Worker 中添加的机密名称 |
| --- | --- |
| 网易云音乐 | `METING_COOKIE_NETEASE` |
| QQ 音乐 | `METING_COOKIE_TENCENT` |
| 酷狗音乐 | `METING_COOKIE_KUGOU` |
| 酷我音乐 | `METING_COOKIE_KUWO` |
| 百度音乐 | `METING_COOKIE_BAIDU` |

1. 在电脑浏览器登录自己的音乐网站，按 F12，打开「网络」，播放一首歌。
2. 点开该音乐网站的歌曲请求，在「请求标头」里找到 `Cookie`。复制它的**整行值**，保留分号和空格，去掉开头的 `Cookie:`，不用加引号。
3. 在 Worker 中添加对应平台的机密，粘贴并保存。重新部署后，选一首原本只能试听的歌，试试能否播放到试听片段之后。

登录过期后更新同名机密即可。能否完整播放取决于平台、地区和账号权限。

<a id="video"></a>

## 🎬 检测视频源和设置转发

在 **视频** 页先选「普通源」「直连」和「JSON」。点单个站点旁的「检测」，或点「检测当前列表」。填入与 `ACCESS_TOKEN` 相同的**代理令牌**后，再检测一次就能对比两条线路。

| 检测结果 | 建议操作 |
| --- | --- |
| 直连显示毫秒数 | 浏览器已读到影片列表，保持直连可以少用 Worker |
| 直连显示「网络或跨域」 | 浏览器没读到列表。可能是网络不通，也可能是站点不允许其他网页读取。填入令牌后试试代理 |
| 直连失败，代理成功 | 选择「智能分流」，让这些站点经过 Worker，其他站点继续直连 |
| 提示未填令牌或令牌无效 | 检查 Worker 是否已经部署 `ACCESS_TOKEN`，再核对网页中的「代理令牌」 |
| 两边都失败 | 换一个站点，稍后再测 |

可以单独指定某个站点直连或走代理。「全部代理」会让所有站点都通过 Worker 请求影片列表，用量会更高。

选好后点 **复制订阅地址**，回到 MoeBlog 的「视频源」[添加订阅](#feeds)。智能分流会把这次选择写进链接。以后重新检测、调整线路或更换令牌，需要重新复制地址，在博客里修改订阅并检查更新。

> [!IMPORTANT]
> 代理只转发清单中已登记站点的影片列表、搜索和详情请求。能搜到片名，仍要看播放设备能否连上实际的视频地址。**代理订阅及其中的站点地址都可能含有令牌**，请勿公开分享。选择 Base58 也不能隐藏令牌。

<details>
<summary>给其他客户端选哪种输出格式？</summary>

MoeBlog 用 JSON。其他客户端明确要求 Base58 时再选择它。普通版、精简版、完整版的直连文件分别为 `standard`、`lite`、`full`，JSON 用 `.json`，Base58 用 `.txt`。

手动拼地址时，`/tv?source=standard&format=0` 表示普通版直连 JSON。直接打开 `/tv` 默认返回完整版。需要代理或智能分流时，建议从页面复制生成的地址。

</details>

<a id="bangumi"></a>

## 📅 设置番剧时刻表

1. 打开 MoeSource 的 **番剧** 页，点 **测试日历**，查看周一到周日的放送数量。
2. 输入番剧编号 `12`，点「查询」，检查标题和封面能否显示。
3. 点 **复制地址**，打开 **MoeBlog 后台 → 扩展服务 → 站点扩展 → 番剧时刻表**。

| 后台选项 | 怎么填 |
| --- | --- |
| Bangumi 接口地址 | `https://moesource.example.workers.dev/bangumi` |
| 番剧封面代理 | 图片加载慢时填同一个地址，显示正常时可以留空 |

保存后打开博客的 **视频 → 番剧时刻表**。后台地址以 `/bangumi` 结尾，别再加 `/calendar`。

<details>
<summary>在 MoonTVPlus 里使用</summary>

打开「动漫数据源配置」，选择「自定义 Base URL」。把同一个地址填到「Bangumi Base URL」，需要转发封面时再填到「Bangumi 图片 Base URL」。

</details>

<a id="manage"></a>

## 🗂️ 管理自己的源

先把仓库复制到自己的 GitHub 账号，再从这份仓库部署。打开部署好的网页，确认右上角的 GitHub 链接指向**自己的仓库**。源文件和订阅会公开，请先清除账号、Cookie 和个人密钥。

| 要改的内容 | 在网页上操作 | 直接在 GitHub 上修改 |
| --- | --- | --- |
| 小说源 | 「小说与漫画 → 管理源」上传或粘贴 JSON，可点「格式化 JSON」整理缩进 | [sources/novel](sources/novel) 中每个 `.json` 放一个小说源。更新时保留 `bookSourceUrl`，听书源使用下方独立入口 |
| 漫画源 | 同一入口上传或粘贴漫画脚本。更新时保留原来的 `key`，并更新 `version` | [sources/comic](sources/comic) 中每个 `.js` 放一个 Venera 漫画源 |
| 听书源 | 在「听书 → 管理源」上传或粘贴模块，更新时保留 `id` | [sources/listen](sources/listen) 每个源一个 `.mjs` 文件，文件名使用源的 `id` |
| 视频源 | 在「视频」页点「在 GitHub 管理视频源」 | 按 [sources/video.json](sources/video.json) 中 `api_site` 的现有格式增删站点 |

添加或修改源文件时，点 **检查并预览**，核对目标仓库和文件名后确认提交。要删除源文件，在列表点「编辑」再点「删除源」。网页会将改动提交到自己的 `main` 分支。

<details>
<summary><strong>网页提交时需要的 GitHub 令牌怎么填？</strong></summary>

打开 [GitHub 令牌创建页](https://github.com/settings/personal-access-tokens/new)，只选择自己的 MoeSource 仓库。把 **Contents（仓库内容）** 权限设成 **Read and write（读写）**。生成后仅填在自己站点的提交确认框里，Worker 不需要这个值。

不想填写令牌，也可以在自己仓库中找到表格里的相同目录，直接编辑文件。

</details>

**提交后还要等网站更新。** 接好了 Cloudflare 自动构建就等部署完成，手动部署则运行 `npm run deploy:api`。然后在自己的页面复制订阅地址，到 MoeBlog 替换原先的公开订阅，再点「检查更新」。从仓库移除一个源，博客里已导入的副本仍会保留。

<a id="faq"></a>

## 💡 常见问题

<details>
<summary><strong>打开在线工具，为什么要连接「我的 Worker」？</strong></summary>

[在线工具](https://konollo.github.io/MoeSource/)由 GitHub Pages 提供网页和公开订阅。音乐、视频代理和番剧功能需要你自己的 Worker。

在音乐、视频或番剧页顶部填入 `https://名称.子域.workers.dev`，末尾不加路径，点「连接」。地址会记在当前浏览器里。使用自定义域名时，直接打开自己的站点即可。

连接只切换媒体接口。站点清单、直连订阅和源管理仍属于当前网页。要维护自己的源，请直接打开自己的 MoeSource。

</details>

<details>
<summary><strong>找不到自己的仓库，或想单独发布 GitHub Pages</strong></summary>

以下选项用于生成网页，通常保持默认即可。请勿在这里填写密码和 Cookie。

| 名称 | 什么时候填 |
| --- | --- |
| `MOESOURCE_REPOSITORY` | 网页没识别出仓库时，在 Cloudflare 构建设置中填 `GitHub用户名/仓库名`，重新部署 |
| `MEDIA_API_ORIGIN` | 网页和 Worker 分开放时填 Worker 网址，末尾不加路径。用 GitHub Pages 时填在仓库的 Actions 变量中 |
| `ENABLE_PAGES` | 自己的仓库要发布 Pages 时，将 Pages 来源选成 GitHub Actions，再把这个 Actions 变量设为 `true` |
| `MOESOURCE_PAGES` | Pages 发布流程自动填 `true`，用于显示「我的 Worker」连接栏 |
| `ASSETS` | Cloudflare 按 [wrangler.jsonc](wrangler.jsonc) 关联网页和订阅文件，自动配置即可 |

GitHub Pages 和 Worker 分别发布。Pages 更新成功后，如果自己的 Worker 内容仍是旧版，请检查 Cloudflare 的构建记录。

</details>

<details>
<summary><strong>怎么确认部署成功？</strong></summary>

在自己的网址后面加 `/health`，能看到 `"ok": true` 说明 Worker 可以响应。`proxy` 显示 `false` 表示还没设置视频代理令牌，直连仍可用。

接着选一个真正要用的功能验证。打开小说订阅看看有没有书源，点音乐页的「测试接口」试听一首歌，或者打开 `/bangumi/calendar` 检查一周放送数据。

</details>

---

## 📄 许可协议

MoeSource 的自有代码和文档采用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)。第三方代码、依赖和素材遵循各自的许可。

源文件归各自作者所有。导入前请确认来源可信，并遵守作者的使用说明。
