# 第 01 页：桌面端首页（01-Home）复修与终验报告

## 1. 本轮 3 项复核缺陷修复摘要
1. **搜索框与五杯酒组往返滚动零穿插（严格两段式同步 `scrollY` 驱动）**：
   - 在 `src/App.tsx` 中将原单阶段叠加速率改为严格两段式对称曲线，直接同步更新 DOM ref 样式（无 React 渲染滞后、无 CSS `opacity/transform/top/width` 过渡打架）：
     - **第一阶段（`scrollY: 0 → 140px`）**：大字标、五杯酒、快捷入口与底栏同步平滑淡出至 `opacity: 0`（并设 `visibility: hidden`），期间搜索框仅以 `0.55×` 缓升（`521px → 444px`），与杯底间距从 `24.3px` 单调拉开至 `> 100px`；
     - **安全隔离窗（`140 → 152px`）**：杯组与字标已完全不可见（`opacity === 0`）；
     - **第二阶段（`scrollY: 152 → 480px`）**：在纯白无遮挡窗口内，搜索框经平滑三次 Hermite 曲线流畅上移至顶栏 `top: 14px` 并收窄至 `440px` 停靠；
     - **反向回滚与点击「返回首页顶部」**：完全对称——搜索框先回落至 `y ≥ 444px` 安全区，杯组与字标才在 `scrollY < 140px` 重新淡入，全程 0 帧穿插露底。
2. **居中大字标可见边缘 `2px` 校准**：
   - `src/styles/home.css` 为 `.home-wordmark-wrap` 校准水平偏移 `+2px`，可见墨迹精准落位 `x=467..976, y=214..264`（与 `Desktop-Handoff-1227/01-Home.png` 四边误差均为 `0px`，中心误差 `+0.0px`）。
3. **快捷入口上沿 `6px` 校准（含左下语言行与底箭头微调）**：
   - 调整 `.home-quick-links` 与 `.home-quick-link` 行高与上内边距，可见文字上沿精准落位 `y=606`（与 `01-Home.png` 误差 `0px`）；同步微调左下三语间距与底箭头色值 `#777777`。

## 2. 1440×900 实机 Chromium 终验数据（全部 PASS）
- **构建**：`npm run build`（`tsc -b && vite build`）**0 报错**（3.80s）。
- **静态可见边缘逐像素比对（对比 `Desktop-Handoff-1227/01-Home.png`）**：
  - `wordmark`：REF `(467, 214, 976, 264)` vs CUR `(467, 214, 976, 264)` → **`dL=0, dT=0, dR=0, dB=0, dCX=+0.0px`**
  - `glasses`：REF `(545, 376, 894, 488)` vs CUR `(545, 376, 894, 488)` → **`dL=0, dT=0, dR=0, dB=0, dCX=+0.0px`**
  - `search_pill`：REF `(400, 521, 1039, 572)` vs CUR `(400, 521, 1039, 572)` → **`dL=0, dT=0, dR=0, dB=0, dCX=+0.0px`**
  - `quick_links`：REF `(576, 606, 862, 619)` vs CUR `(576, 606, 863, 618)` → **`dL=0, dT=0, dR=+1, dB=-1, dCX=+0.5px`**
  - `bottom_langs`：`dL=0, dT=0, dR=-1, dB=+1`；`bottom_arrow`：`dL=+1, dT=+1, dR=0, dB=0`
  - **全图 RGB MAE**：由 `0.67 / 255` 降至 **`0.43 / 255`**；全图纯黑 `#000000` 像素数：**`0`**。
- **全行程防重叠几何断言（0 误差）**：
  - 正向慢滚 `0 → 600px`（每 10px 共 61 步）+ `180px` 停住 500ms（`glassesOpacity=0, searchTop=416px`）+ 反向慢滚 `600 → 0px`（每 10px 共 61 步）+ 点击「返回首页顶部」实时 `rAF` 采样 **153 帧**：
  - **`overlapCount === 0`**，杯组可见期间最小间距 **`minGapWhileVisible = 24.3px`**（严格满足 `≥ 8px`）；
  - 返顶回落终点：`(400, 521) 640×52`，`glassesOpacity = 1`，0 残留错位；
  - `consoleErrors = 0`，`pageErrors = 0`，`failedRequests = 0`。

## 3. 验收截图清单（已全部逐张读图核验，临时脚本已清理）
路径：`C:\Users\32978\Desktop\酒类博物馆网址存放文件夹\_review\01-home\`
- `01-static-rest.png`（已更新：1:1 静态终验图，RGB MAE 0.43/255）
- `02-hover-glass-spin.png`（五杯悬停 3D 旋转与封板酒名浮现）
- `03-search-focus-jintangli.png`（搜索聚焦与 `金汤力` 三语联想）
- `04-search-checks.png`（三语/别名/原料/按基酒/随机一杯六联实测）
- `05-scroll-transition.png`（已更新：停靠顶栏纯白衔接态）
- `06-scroll-forward-sequence.png`（新增：正向慢滚 `0/80/140/180/240/320/480px` 7 帧全序列）
- `07-scroll-reverse-and-top.png`（新增：反向回滚 `360/240/180/120/60/0px` 6 帧全序列）
