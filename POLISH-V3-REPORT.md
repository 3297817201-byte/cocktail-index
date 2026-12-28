# Cocktail Index · 桌面端动效节奏、方案 A 与全站返回精修报告（Polish v3）

- **项目目录**：`C:\Users\32978\Desktop\酒类博物馆网址存放文件夹`
- **构建状态**：`tsc -b && vite build` 0 报错（`dist/assets/index-BU4PVECz.js` 91.36 KB gzip，`dist/assets/index-D38BIaE1.css` 8.17 KB gzip）
- **实机验证环境**：Playwright Chromium `1440 × 900` 与 `1920 × 1080`，控制台报错 `0`、页面异常 `0`、网络/图片 404 `0`、横向溢出 `0px`

---

## 一、已完成精修项清单

### 1. 首页 ↔ 第 02 屏画廊 ↔ 第 03 屏按原料图鉴：柔和慢节奏选屏滑行（~960ms）
- 新增统一缓动滚动工具 `src/lib/smoothScroll.ts`（`requestAnimationFrame` + `easeInOutQuart`，支持 `prefers-reduced-motion: reduce` 与用户随时反向滚轮/手拖立即接管，绝不抢控制权）。
- 移除此前偏急的浏览器原生 `scroll-snap-type: y mandatory`，改为基于滚轮与底部 `↓` 按钮的 `960ms` 缓慢画廊呼吸选屏过渡。
- 严格保留两段式零穿插搜索框停靠曲线：实测从 `0px` 缓滑至 `900px` 全程 `overlap === false`，落定第 2 屏后搜索框稳停 `top: 14px` 完整无裁切。

### 2. 采纳方案 A：首页三屏无缝衔接（01 首页 → 02 双中心画廊 → 03 按原料 1,215 图鉴）
- 抽取共享组件 `src/components/PantryIndexSection.tsx`，在首页第 02 屏双中心画廊正下方直接挂载完整的「9 大类 3×3 原料筛选 + 5 列 1,215 全量图鉴」第 03 屏模块。
- 第 03 屏配备轻柔呼吸感渐显入场（`opacity 0→1 + translateY(24px→0)`，`760ms cubic-bezier(0.22, 1, 0.36, 1)`）。
- 选屏吸附仅作用于第 01 屏 ↔ 第 02 屏及进入第 03 屏顶部；进入第 03 屏后为 **100% 自由流畅的原生滚动**（实测在 `1824px → 2304px` 自由顺滑下滚，绝不锁死卡顿）；独立路由 `/index` 同步保留且样式完全一致。

### 3. 详情页下滑联动：上方实体书酒卡渐缩 + 下方衍生推荐渐大
- 在 `src/pages/CocktailDetailPage.tsx` 中建立实时 `scrollY` 连续缩放视差联动（`progress: 0 → 1`）：
  - **上方书卡（`.detail-book-parallax`）**：随滚动连续从 `scale(1.0)` 缩至 `scale(0.76)`、透明度柔和降至 `0.32`、轻退 `-28px`；
  - **下方衍生推荐区（`.detail-arc-block`）**：同步从 `scale(0.78)`、`opacity: 0.25`、`translateY(48px)` 连续放大并回正至 `scale(1.0)`、`opacity: 1.0`、`translateY(0)`；
  - 向上回滚完全对称可逆；点击书卡下方圆形 `↓` 按钮以 `960ms` 缓慢缓动滚至最佳居中视窗。

### 4. 衍生推荐弧线：60fps 连续浮点位置 `arcPos` 物理插值
- 重写 `src/components/ArcRecommendations.tsx`，彻底告别离散整数跳帧：
  - 支持指针按住左右跟手拖拽、横向触控板/滚轮滑动、点击左右空白区或 `<` / `>` 轻箭头；
  - 每张卡的横向位移 `dx`、弧线下沉 `dy`、倾角 `rotate`（`-6° → 0° → +6°`）、缩放 `scale`（`0.78 → 1.0 → 0.78`）与透明度全部按 `offset = index - arcPos` 逐帧连续平滑插值；
  - 点击两侧倾斜卡片 → 以 `520ms` 柔和无回弹减速平滑旋入正中聚焦；点击已居中的主卡 → 触发 FLIP 从小到大展开并切换至该衍生酒款的完整实体书详情页。

### 5. 全站呼吸感动效统一 & 全页面内返回按钮补齐
- **呼吸感统一**：路由切换统一增加 `.page-breathe-enter` 轻柔淡入微移；杯型图鉴（`GlasswarePage`）切换 21 款杯卡时左杯与右文同步应用 `.glassware-breathe` 柔和淡入；原料筛选重排、搜索联想与首页悬停统一使用舒缓曲线并尊重 `prefers-reduced-motion: reduce`。
- **全站来源栈与页内返回按钮**：在 `src/lib/router.ts` 中维护站内来源历史栈（记录真实来源页路径、滚动位置与显示标签），除首页第 01 屏外，所有子页左上克制位置均已补齐冷炭浅灰（`#5F6368`，hover `#1F2937`）页内返回按钮：
  - `/cocktail/:id`：按真实来源动态显示（如 `← 返回杯型图鉴` / `← 返回双中心画廊` / `← 返回全部图鉴` / `← 返回首页` / `← 返回上一款酒`）；
  - `/index`、`/glassware`、`/about`：均具备真实回退与原滚动/筛选状态恢复，直接打开兜底 `← 返回首页`。

---

## 二、实机分帧验证数据与验收图路径

所有实机验证图均位于 `C:\Users\32978\Desktop\酒类博物馆网址存放文件夹\_review\polish-v3\`，并已逐张审图核验：

1. **`01-home-slow-glide.png`**（首页缓缓上滑 4 帧实测）：
   - `0ms (scrollY=0px)` → `~240ms (37px, gOp=0.69)` → `~520ms (710px, gOp=0, searchTop=14px)` → `~1100ms (900px 整屏落定)`，0 遮挡、搜索框完整不裁切。
2. **`02-detail-scale-parallax.png`**（详情页上缩下大连续联动 4 帧实测）：
   - `0%`：`bookScale=1.000, arcScale=0.780`
   - `35%`：`bookScale=0.916, arcScale=0.857`
   - `70%`：`bookScale=0.832, arcScale=0.934`
   - `100%`：`bookScale=0.760, arcScale=1.000`
3. **`03-arc-continuous-drag.png`**（衍生弧线连续拖拽与侧卡居中 3 帧实测）：
   - 静止 `arcPos=0`（`cucumber-gin-and-tonic`）→ 跟手拖拽中段 `arcPos=0.638`（连续弧线倾角/缩放/透明度插值）→ 点击侧卡平滑落位 `arcPos=2`（`strawberry-gin-and-tonic`）。
4. **`04-home-3screens-and-back-buttons.png`**（首页第 03 屏方案 A + 全部子页返回按钮实测）：
   - 首页第 03 屏无缝加载全部 1,215 款且自由滚动正常（`1824 → 2304`）；
   - `/glassware`（`← 返回首页`）、`/cocktail/dry-martini`（`← 返回杯型图鉴`）、`/about`（`← 返回杯型图鉴`）、`/index`（`← 返回关于我们`）全部就位且点击回退正常。
5. **`1920 × 1080` 宽屏复核**：
   - 第 02 屏双中心画廊与详情页均 0 破图、0 报错、`scrollWidth === 1920` 无横向溢出。
