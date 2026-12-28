# Cocktail Index · 全局顶栏搜索与显式「首页」入口修复报告

- **项目目录**：`C:\Users\32978\Desktop\酒类博物馆网址存放文件夹`
- **构建状态**：`tsc -b && vite build` 0 报错（`dist/assets/index-0vaQ9gMt.js` 97.04 KB gzip，`dist/assets/index-B29nOlZ4.css` 9.51 KB gzip）
- **实机验证**：Playwright Chromium `1280 × 800`、`1440 × 900`、`1920 × 1080` 全路由核验，控制台报错 `0`、页面异常 `0`、失败请求 `0`、碰撞/折行 `0`、横向溢出 `0px`

---

## 一、两大可用性痛点修复详情

### 1. 全站子页顶栏中央接入同源极简搜索栏（1,215 款三语直搜 + 按基酒）
- 新增 `src/lib/kbContext.tsx` 将全量知识库与基酒分组通过 Context 注入全部子页共用顶栏 `SiteHeader.tsx`；扩展 `HomeSearchBar.tsx` 支持 `embedded` 嵌入模式，直接复用于所有子页顶栏正中央（`440px × 40px`，1280px 下自适应 `390px`，`#F5F6F7` 全圆角细线放大镜 + 完整三语/别名/拼音/原料实时联想 + `按基酒` 浮层 + `/` 与 `Cmd/Ctrl+K` 快捷键）。
- 覆盖全部子页：`/index`、`/daily`、`/cocktail/:id`、`/glassware`、`/about`；在 `PantryIndexSection.tsx` 增加 URL 筛选参数同步（在 `/index` 顶栏选基酒即时刷新列表）；在 `CocktailDetailPage.tsx`、`GlasswarePage.tsx`、`AboutPage.tsx` 的全局键盘/滚轮监听中过滤聚焦输入框及搜索下拉内部滚动，彻底避免交互冲突。
- `/about`（`100vh` 锁高页）将裁剪容器下沉至 `.about-stage-clip`（位于 `SiteHeader` 下方），并提升 `.site-header` `z-index: 80` / `.search-popover` `z-index: 95`，实测搜索 `尼格罗尼` 时下拉面板完整浮出（`height: 404px`, `clickableUnclipped: true`）且 `scrollHeight === 900` 纹丝不动。
- 首页第 01 屏静止态（`scrollY = 0`）原貌完全保留，下滚后无缝停靠顶栏中央，形成全站统一视觉连续性。

### 2. 子页右上补齐显式「首页」入口 + 双入口一键必回首页最顶端
- 在 `SiteHeader.tsx` 右上导航首位补齐显式 **`首页`**（完整 5 项：`首页 · 每日推荐 · 鸡尾酒图鉴 · 杯型图鉴 · 关于我们`），同时强化左上 `cocktail index` 字标 hover 反馈（`opacity 0.78 → 1`、`cursor: pointer`、`title="返回首页"`）。
- 在 `src/lib/router.ts` 新增 `navigateHomeTop()`：点击右上 `首页` 或左上 `cocktail index` 时立刻取消任意进行中的平滑滚动、清空残存滚动恢复标记、跳转至 `/` 并于同步及下一动画帧双保险重置 `window.scrollTo(0, 0)`，确保从 `/index`、`/daily`、`/glassware`、`/about` 任何页面点击均 100% 瞬间稳妥回到首页第 01 屏五杯静止态。
- 首页本身保持右上 4 项（`每日推荐 · 鸡尾酒图鉴 · 杯型图鉴 · 关于我们`），完整保住首页原稿留白。

---

## 二、全视口实机核验数据

- **四联验收图**：`C:\Users\32978\Desktop\酒类博物馆网址存放文件夹\_review\global-nav-search\01-global-header-verified.png`（已亲自审图核验）
- **顶栏三段安全间距实测（0 碰撞、0 折行）**：
  - `1280 × 800`：左字标 `..204px` | 中搜索 `445..835px (390px)` | 右 5 项 `942..1256px`
  - `1440 × 900`：左字标 `..249px` | 中搜索 `500..940px (439px)` | 右 5 项 `1062..1408px`
  - `1920 × 1080`：左字标 `..249px` | 中搜索 `740..1180px (440px)` | 右 5 项 `1542..1888px`
- **回首页实测**：从 `/index`、`/daily`、`/glassware`、`/about` 分别点击右上 `首页` 与左上 `cocktail index`，全部 8 组路径均断言命中 `/` 且 `scrollY === 0`、五杯酒 `opacity === 1`。
