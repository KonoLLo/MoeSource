<h1 align="center"><img src="web/mark.svg" width="36" alt=""> MoeSource</h1>

<p align="center">
  <strong>专为 <a href="https://github.com/KonoLLo/MoeBLog">MoeBlog</a> 设计的配套工具</strong><br>
  小说与漫画订阅 · 视频源检测 · 音乐播放 · 番剧日历
</p>

<p align="center">
  <a href="https://konollo.github.io/MoeSource/#reading"><img src="web/novel.svg" width="88" alt="小说"></a>
  <a href="https://konollo.github.io/MoeSource/#music"><img src="web/music.svg" width="88" alt="音乐"></a>
  <a href="https://konollo.github.io/MoeSource/#reading"><img src="web/comic.svg" width="88" alt="漫画"></a>
</p>

<p align="center">
  <a href="https://konollo.github.io/MoeSource/"><strong>打开在线工具 ↗</strong></a>　·　<a href="#部署到-cloudflare">自己安装</a>　·　<a href="#worker-变量怎么填">变量怎么填</a>
</p>

**部分功能也兼容其他软件。** 「阅读」可以导入小说源，Venera 可以订阅漫画源，MoonTVPlus 可以使用番剧代理。

> [!TIP]
> 想给博客加几个源，复制下面的订阅地址就能用。需要播放歌单、转发视频请求或加载番剧日历，再[安装自己的 MoeSource](#部署到-cloudflare)。

[订阅](#给博客添加订阅)　·　[音乐](#在博客里播放音乐)　·　[视频](#检测视频源)　·　[番剧](#设置番剧时刻表)　·　[管理源](#管理自己的源)

## 给博客添加订阅

| 订阅地址 | 清单里有什么 |
| --- | --- |
| [小说源](https://konollo.github.io/MoeSource/novel/index.json) | 可搜索和阅读小说的站点 |
| [漫画源](https://konollo.github.io/MoeSource/comic/index.json) | 漫画站点和各自的源文件 |
| [视频普通版](https://konollo.github.io/MoeSource/video/standard.json) | **日常推荐**，去掉已停用的站点和成人内容 |
| [视频精简版](https://konollo.github.io/MoeSource/video/lite.json) | 只去掉已停用的站点，含成人内容 |
| [视频完整版](https://konollo.github.io/MoeSource/video/full.json) | 全部站点，含停用站点和成人内容 |

1. 电脑上右键表中的链接，手机上长按，选择「复制链接地址」。
2. 打开 **MoeBlog 后台 → 媒体资源**，选择「小说源」「漫画源」或「视频源」，点「订阅管理 → 添加订阅」。
3. 名称可以自己起，例如「我的小说源」。把刚才复制的整条链接粘贴到地址栏，点「保存订阅」。
4. 点「检查更新」，勾选需要的站点。小说和漫画点「导入或更新」，视频点「核对所选项」，最后点「确认执行」。

导入后，回到对应的源列表就能看到选中的站点。以后更新也从「检查更新」开始。

只想拿到一个小说源或漫画源，可以打开[小说与漫画](https://konollo.github.io/MoeSource/#reading)，搜索名称，点右侧「下载」。要长期跟随更新，就用上表里的清单地址。

## 部署到 Cloudflare

Cloudflare 可以替你运行一份 MoeSource。这份服务在控制台里叫 **Worker**。你会得到一个自己的网址，用它打开管理页面，也用它连接博客。

<p align="center">
  <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/KonoLLo/MoeSource"><img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare"></a>
</p>

1. 登录 Cloudflare，点上面的按钮，按提示连接 GitHub，给自己的项目起个名字，例如 `moesource`。
2. 如果页面要求填写「构建命令」和「部署命令」，分别填 `npm run build` 和 `npm run deploy`。不用另外开通数据库或存储。
3. 按下一节填好变量，点「部署」。等页面提示成功，打开分配给你的 `workers.dev` 网址。能看到「音乐」「视频」「番剧」「小说与漫画」四个入口，就可以开始用了。

下文用 `https://moesource.example.workers.dev` 举例。**请把它换成你自己的网址**，包括开头的 `https://`。如果已经绑定了自己的域名，用那个域名也可以。

## Worker 变量怎么填

如果安装时没看到填写入口，打开 **Cloudflare → Workers 和 Pages → 你的 Worker → 设置 → 变量和机密 → 添加**。类型选 [Secret（机密）](https://developers.cloudflare.com/workers/configuration/secrets/)。每次添加一项，「名称」照抄下方的英文名，「值」填你自己设置的内容，保存后点「部署」。

**只用订阅、视频直连和番剧时刻表，不需要填写下面的变量。** 想用音乐和视频转发时，自己设好这三个不同的值即可，无需申请。

**1. 视频代理令牌**　`ACCESS_TOKEN`

用密码管理器生成一串随机字母和数字，建议 32 位以上。需要 MoeSource 帮你访问视频源时，把同一个值填进视频页的「代理令牌」。留空时只能直连。

**2. 音乐链接密钥**　`METING_TOKEN`

另外生成一串随机值，让 Worker 核对播放、封面和歌词链接是否由它生成。只在 Cloudflare 填一次，博客里不用填。留空会沿用公开的默认值，建议自己设置。

**3. 音乐页面密码**　`METING_PASSWORD`

设置一个打开「音乐」页面时要输入的密码，最多 256 个字符。留空或和前两个值中的任意一个相同，页面都会保持锁定。博客播放器仍可正常请求歌曲。

<details>
<summary>怎样从在线工具连接自己的 Worker？</summary>

在本项目的[音乐](https://konollo.github.io/MoeSource/#music)、[视频](https://konollo.github.io/MoeSource/#video)或[番剧](https://konollo.github.io/MoeSource/#bangumi)页面顶部找到「我的 Worker」。填入自己的 `https://…workers.dev` 地址，末尾不用加 `/api` 或 `/bangumi`，点「连接」。只连接自己信任的服务，地址会保存在当前浏览器中。

如果用的是自定义域名，直接打开自己的域名即可。

</details>

## 在博客里播放音乐

### 先试一首歌

打开自己的 MoeSource，点 **音乐**，输入刚设好的音乐页面密码。选择「网易云音乐 → 单曲」，填 `347230`，点「测试接口」。看到《海阔天空》后，点播放试听。

也可以选「搜索」输入歌名，或选「歌单」「专辑」「歌手」填对应编号。点「复制链接」能获取这次查询的完整地址，列表里还可以查看封面和歌词。

### 把歌单放到博客

进入 **MoeBlog 后台 → 服务与扩展 → 扩展服务 → 音乐播放器**。下面以网易云歌单为例。

| 后台选项 | 填写示例 |
| --- | --- |
| Meting API | `https://moesource.example.workers.dev/api` |
| 平台 | 网易云 |
| 类型 | 歌单 |
| ID | 歌单网址里 `id=` 后面的数字。例如 `id=123456` 就填 `123456` |

保存后回到博客首页，点播放器试听。以后换歌单只需改 ID。想先试刚才那首歌，就把类型改成「单曲」，ID 填 `347230`。

<details>
<summary>已经填了带 :server、:type 和 :id 的长地址，还要改吗？</summary>

可以继续用。下面两种写法都会按博客里选择的平台、类型和编号找歌。

```text
https://moesource.example.workers.dev/api
https://moesource.example.workers.dev/api?server=:server&type=:type&id=:id
```

如果直接粘贴某首歌的完整链接，链接中已有的编号会优先使用。想在后台自由换歌单，推荐第一种写法。

</details>

### 配置会员 Cookie

Cookie 是音乐网站用来记住你已登录的一段文字。**不使用会员账号就跳过这一节。**

> [!WARNING]
> 音乐页的密码只锁住网页。知道 `/api` 或 `/music` 地址的人仍可以获取歌曲链接，可能用到你的会员权益。公开使用时建议留空。请勿把 Cookie 发给别人、贴进博客或提交到 GitHub。

只添加自己需要的平台，仍然选 **Secret（机密）**。

| 你的音乐账号 | 变量名 |
| --- | --- |
| 网易云音乐 | `METING_COOKIE_NETEASE` |
| QQ 音乐 | `METING_COOKIE_TENCENT` |
| 酷狗音乐 | `METING_COOKIE_KUGOU` |
| 酷我音乐 | `METING_COOKIE_KUWO` |
| 百度音乐 | `METING_COOKIE_BAIDU` |

1. 在电脑浏览器登录自己的音乐网站。按 F12 打开「网络」，播放一首歌，点开该网站的歌曲请求，在「请求标头」里找到 `Cookie`。
2. 把 `Cookie:` 右边的值**整行复制**到对应变量里，保留分号和空格，不带 `Cookie:` 前缀，不加引号。
3. 部署后再试一首原来只能试听的歌，看能否播放到试听片段之后。登录过期时更新同名变量即可。能否完整播放还取决于平台、地区和账号权限。

`METING_NETEASE_REAL_IP` 通常留空。只有需要告诉网易云一个指定的 IP 地址时才填，其他平台不受影响。它不会改变 Worker 实际上网用的地址。

## 检测视频源

打开自己的 MoeSource，点 **视频**，先选「普通源」和「直连」。给 MoeBlog 用时，输出格式选 **JSON**。只有其他软件明确要求时才选 Base58。

点单个站点旁的「检测」，也可以点「检测当前列表」一起检查。**直连**是浏览器自己访问站点，**代理**是让 Worker 帮你访问。

| 页面显示 | 你可以怎么做 |
| --- | --- |
| 直连显示毫秒数 | 浏览器成功拿到了影片列表，继续用直连即可 |
| 直连显示「网络或跨域」 | 浏览器没能读到列表。可能是网络不通，也可能是站点不允许其他网页读取，仍可试试代理 |
| 代理显示「未填令牌」或「令牌无效」 | 在「代理令牌」中填入与 Worker 里 `ACCESS_TOKEN` 相同的值，再点检测 |
| 直连失败，代理显示毫秒数 | 选择「智能分流」，让这个站点走代理，其余能直连的站点照常直连 |
| 两边都失败 | 暂时换一个站点，稍后再测 |

还可以给某个站点选「指定直连」或「指定代理」。选「全部代理」会让所有站点都经过 Worker，用量也会增加。

设好后点「复制订阅地址」，按[添加订阅](#给博客添加订阅)的步骤导入「视频源」。修改选择后要重新复制地址。**包含令牌的地址不要公开分享。**

检测成功表示能拿到影片列表。实际播放时，播放器还需要能连上视频所在的网站。

## 设置番剧时刻表

1. 打开自己的 MoeSource，点 **番剧 → 测试日历**。看到周一到周日的放送数量，说明日历可以读取。
2. 输入番剧编号 `12`，点「查询」。如果能看到标题和图片，说明封面也能加载。
3. 点「复制地址」，打开 **MoeBlog 后台 → 服务与扩展 → 扩展服务 → 番剧时刻表**，按下表填写。

| 后台选项 | 填写内容 |
| --- | --- |
| Bangumi 接口地址 | 刚复制的地址，例如 `https://moesource.example.workers.dev/bangumi` |
| 番剧封面代理 | 封面加载慢时填同一个地址，图片能正常打开就留空 |

保存后打开博客的番剧时刻表查看。地址末尾保留 `/bangumi`，无需再加 `/calendar`。

使用 MoonTVPlus 时，在「动漫数据源配置」里选择「自定义 Base URL」，把同一个地址填到「Bangumi Base URL」。需要转发图片时，再填到「Bangumi 图片 Base URL」。

## 管理自己的源

想自己增删源，请打开**自己部署的 MoeSource**。先确认右上角的 GitHub 链接指向自己的仓库。

- **新增小说或漫画源**　打开「小说与漫画 → 管理源」，上传一个文件或粘贴内容。小说源可以点「格式化 JSON」整理换行和缩进。
- **修改或删除**　在源清单中点「编辑」，改好后点「检查并预览」，或点「删除源」。修改漫画时保留原来的 `key`，并把 `version` 改成新版本号。
- **修改视频源**　打开「视频」，点列表下方的「在 GitHub 管理视频源」，按已有条目的格式修改并保存。

<details>
<summary>网页提交时提示填写 GitHub 令牌，怎么处理？</summary>

GitHub 用这串字符确认你有权修改仓库。打开 [GitHub 创建令牌页面](https://github.com/settings/personal-access-tokens/new)，只选择自己的 MoeSource 仓库，把 [Contents 权限](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents)设为 **Read and write（读写）**。把生成的值填到确认提交页面即可，Worker 里不用填。

也可以直接在 GitHub 修改 [小说源](sources/novel)、[漫画源](sources/comic) 和 [视频源](sources/video.json)，把改动保存到 `main`。

</details>

等自己的页面更新后，从那里复制订阅地址。**如果原来用的是本项目的公开订阅，请在 MoeBlog 中换成自己的地址。** 以后在后台点「检查更新」就能看到变动。删除清单里的源不会自动删除已经导进博客的副本。

<details>
<summary>找不到自己的仓库，或想把网页单独放到 GitHub Pages</summary>

一键安装通常不用改下面的选项。它们是在生成网页时使用的，请勿在这里填任何密码。

| 名称 | 什么时候填 |
| --- | --- |
| `MOESOURCE_REPOSITORY` | 网页认不出你的仓库时，在 Cloudflare 的构建设置里填 `你的GitHub用户名/仓库名`，然后重新部署 |
| `MEDIA_API_ORIGIN` | 网页和 Worker 分开放时，填自己的 Worker 网址，末尾不加路径。使用 GitHub Pages 时，在 GitHub 仓库的 Actions 变量里填 |
| `ENABLE_PAGES` | 想让自己的仓库发布 GitHub Pages 时，把仓库的 Pages 来源选为 GitHub Actions，再把这个 Actions 变量设为 `true` |
| `MOESOURCE_PAGES` | 由项目自动填写，用来让独立网页显示「我的 Worker」连接栏 |
| `ASSETS` | Cloudflare 自动接好网页和文件，无需填写 |

</details>

---

源文件归各自作者所有。导入前请确认来源可信，并遵守作者的使用说明。
