<p align="center"><img src="web/mark.svg" width="62" alt=""></p>
<h1 align="center">MoeMedia</h1>
<p align="center">小说与漫画源订阅</p>
<p align="center"><a href="https://konollo.github.io/MoeMedia-API/">打开订阅页</a>　·　<a href="https://konollo.github.io/MoeMedia-API/novel/index.json">小说源 JSON</a>　·　<a href="https://konollo.github.io/MoeMedia-API/comic/index.json">漫画源 JSON</a>　·　<a href="https://github.com/KonoLLo/MoeMedia-API/actions/workflows/pages.yml">发布记录</a></p>

## 使用订阅

在[订阅页](https://konollo.github.io/MoeMedia-API/)复制地址，粘贴到客户端对应的订阅栏。也可以搜索名称、筛选类型，下载单个文件。

| 类型 | 订阅地址 | 内容 |
|---|---|---|
| 小说 | `https://konollo.github.io/MoeMedia-API/novel/index.json` | 阅读格式的书源对象数组 |
| 漫画 | `https://konollo.github.io/MoeMedia-API/comic/index.json` | Venera 配置列表和同目录下的相对脚本路径 |

在 MoeBLog 后台打开「媒体资源」，选择「小说源」或「漫画源」，进入「订阅管理」。添加对应地址后点「检查更新」，核对差异再选择要应用的源。只想导入一次时，小说可以下载合集，漫画可以使用「订阅导入」。

订阅会分发第三方规则和脚本。请先检查内容，再决定是否让阅读客户端运行它们。此项目不托管书籍正文、漫画图片或个人阅读记录。

## 维护源文件

### 在网页上改

1. 点右上角「管理源」新增，或从清单点「编辑」。可以上传文件，也可以直接编辑内容。
2. 点击「检查并预览」，确认文件和目标分支。删除也有单独的确认步骤。
3. 使用仅授权本仓库、具有 `Contents: Read and write` 权限的 [GitHub 细粒度令牌](https://github.com/settings/personal-access-tokens/new)提交。令牌只用于当前请求，直接发送到 GitHub，不写入本地存储。也可以点「在 GitHub 管理」，用已登录的 GitHub 账户修改仓库。
4. 等[发布任务](https://github.com/KonoLLo/MoeMedia-API/actions/workflows/pages.yml)完成，再刷新订阅。遇到文件冲突时先核对最新版本。

公开仓库中的所有文件及历史提交均可下载。请勿上传个人 Cookie、密码、令牌、私有接口密钥或包含个人信息的备份。

### 直接改仓库

| 目录 | 文件要求 | 更新时保留 |
|---|---|---|
| [sources/novel](sources/novel) | 每个 UTF-8 `.json` 放一个书源对象，含名称、地址和阅读规则 | `bookSourceUrl`，包括末尾的斜杠 |
| [sources/comic](sources/comic) | 每个 UTF-8 `.js` 放一个继承 `ComicSource` 的顶层类，使用字符串字段 `key`、`name`、`version` | 保留 `key`，替换内容时同步更新 `version` |

在对应目录中添加、替换或删除文件，提交至 `main` 即可。文件名可以自选，每个文件最多 1.5 MB。无需修改清单，也无需提交 `dist/`。删除后，新订阅不再列出该项，已经导入到客户端的副本仍会保留。

- 首次收录的部分漫画源沿用 MoeBLog 手动导入时的标识，映射保存在 [lib/source.js](lib/source.js)。后续新增漫画源默认使用脚本中的 `key`。
- 拷贝漫画保留本站调整过的版本。构建只读取仓库里的文件，不会下载原作者的新版本覆盖本地修改。
- 小说规则中的 `enabled` 按原文件保留，新导入后可按需要启用。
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

浏览器打开 [本地订阅页](http://127.0.0.1:4175/MoeMedia-API/)。本地只预览时无需任何令牌。网页提交操作会写到真实仓库。

源文件的版权和原有声明归各自作者所有，使用前请核对相应的许可和源站要求。
