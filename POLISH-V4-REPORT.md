# Cocktail Index · 4 项细节精修报告（Polish v4）

- **项目目录**：`C:\Users\32978\Desktop\酒类博物馆网址存放文件夹`
- **构建状态**：`tsc -b && vite build` 0 报错（`dist/assets/index-B6zUZy4o.js` 92.33 KB gzip，`dist/assets/index-CNXIiIRM.css` 8.41 KB gzip）
- **实机验证**：Playwright Chromium `1440 × 900` 与 `1920 × 1080`，控制台报错 `0`、页面异常 `0`、失败请求 `0`、破图 `0`、横向溢出 `0px`

---

## 一、4 项精修落地明细

1. **详情页圆形箭头 180° 平滑旋转（`↓` ↔ `↑`）与双向 960ms 缓滑**
   - 修改 `src/pages/CocktailDetailPage.tsx` 与 `src/styles/book-detail.css`：当下滑进度 `progress >= 0.5` 时，`.detail-arc-cue__icon` 以 `480ms cubic-bezier(0.22, 1, 0.36, 1)` 平滑旋转至 `rotate(180deg)`，并同步切换 `aria-label` / `title`（`查看衍生推荐` ↔ `返回酒卡详情`）。
   - `progress < 0.5` 点击以 `960ms` 缓动滚向衍生推荐区；`progress >= 0.5` 点击以 `960ms` 缓动优雅滑回顶部酒卡（`scrollY = 0`）。

2. **右页「沿虚线撕纸」拖拽手势位移防抖锁（根治与 `onClick` 双触发反弹）**
   - 在 `src/components/BookSpread.tsx` 补齐 `onRightPointerMove` / `onRightPointerCancel` 事件透传，在 `src/pages/CocktailDetailPage.tsx` 跟踪每次 pointer 交互的最大位移 `maxDist`。
   - 一旦位移 `> 10px` 或触发 `≥ 34px` 撕开/贴回手势，立即置 `suppressNextClickRef.current = true`（附 `300ms` 兜底自动复位），在 `onClick` 首行拦截后续浏览器合成 `click`，彻底消除拖拽松手后反弹回配方页的问题；同时对 `.book-page--right` 启用 `user-select: none` 保障拖拽清爽顺手。

3. **首页下滑第 2、3 屏后顶栏左上角 `cocktail index` 柔和淡入一键回顶**
   - 修改 `src/pages/HomePage.tsx` 与 `src/styles/home.css`：在 `scrollY = 0` 静止首页保持 `opacity: 0; pointer-events: none; visibility: hidden`（0px 影响已验收的 0.43 MAE 原稿构图）。
   - 当下滚至 `scrollY: 360px → 480px`（搜索框停靠顶栏后），顶栏左上角在与 `SiteHeader` 完全一致的 `left: 41px; top: 29px` 位置以 `208 × 14px` 柔和淡入官方 `About-Wordmark.svg`，点击以 `960ms` 缓动平滑滑回首页顶部 `scrollY = 0` 且回顶后自动隐去。

4. **杯型图鉴（`/glassware`）底端 21 枚切换胶囊改为单行横向可滚条 + 两侧微淡出**
   - 修改 `src/pages/GlasswarePage.tsx` 与 `src/styles/glassware.css`：将底端 21 枚胶囊重构为单行不换行横向滚动条（`flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none`），左右叠加 `32px` 渐隐遮罩（`mask-image`）；支持鼠标拖动横向滑动、悬停垂直滚轮转温和横向滚动、点击胶囊后平滑居中滚动（零页面纵向跳动），完整落位 `1440 × 900` 一屏之内（实测 `top: 829px, bottom: 867px`，底部留白 `33px`，0 裁切）。

---

## 二、实机验证数据与验收图

- **四联实机验收图**：`C:\Users\32978\Desktop\酒类博物馆网址存放文件夹\_review\polish-v4\01-four-fixes-verified.png`（已亲自审图确认）
- **关键实测断言**：
  1. 首页顶栏左上字标：`scrollY=0` 时 `opacity=0, pointerEvents=none` → 第 3 屏 `opacity=1, left=41, top=29, width=208` → 点击后平滑回顶至 `scrollY=0, opacity=0`。
  2. 详情页圆形箭头：顶部 `down` (`matrix(1,0,0,1,0,0)`) → 衍生区 `up` (`matrix(-1,0,0,-1,0,0)`) → 点击回顶至 `scrollY=0, down`。
  3. 右页拖拽防抖锁：真实鼠标向右下拖动 `60px` 松手等待 `820ms` 后稳停 `tearState=story`（0 反弹），再轻点一次正常贴回 `recipe`。
  4. `/glassware` 胶囊条：`21` 枚全部在单行（`rowCount=1`），`scrollWidth=2289 > clientWidth=817`，`bottom=867 <= 900` 无半行裁切；点击第 12 枚自动居中滚至 `scrollLeft=1106`。
