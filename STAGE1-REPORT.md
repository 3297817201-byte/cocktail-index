# 鸡尾酒博物馆（Cocktail Index）阶段 1 完成报告

## 1. 项目目录结构
唯一项目根目录：`C:\Users\32978\Desktop\酒类博物馆网址存放文件夹`（所有权威源目录严格保持只读未改动）

```text
C:\Users\32978\Desktop\酒类博物馆网址存放文件夹\
├── index.html
├── package.json              # Vite 6 + React 19 + TypeScript 5.8 + lucide-react
├── vite.config.ts
├── tsconfig.json / tsconfig.app.json / tsconfig.node.json
├── scripts/
│   ├── build-kb.py           # 可重复运行的多线程统一知识库构建管线
│   └── verify-kb.py          # 阶段 1 全量严苛自检脚本（7 大项 0 报错）
├── src/
│   ├── main.tsx / App.tsx / vite-env.d.ts
│   ├── styles/
│   │   ├── fonts.css         # 6 档离线自托管 WOFF2 @font-face（font-display: swap）
│   │   └── base.css
│   ├── types/kb.ts           # 完整 TypeScript 知识库类型契约
│   └── lib/kb.ts             # Single Source of Truth 数据加载器与三语拼音检索函数
└── public/
    ├── fonts/                # MiSans (L/R/M) + Zen Kaku Gothic New (L/R/M) 子集 WOFF2
    └── kb/
        ├── cocktails.json            # 1,215 款封板酒款 + 绑定 thumb/full/childrenIds
        ├── search-index.json         # 1,215 条三语 + 拼音 + 缩写 + 原料检索索引
        ├── ingredients-index.json    # 9 大类 134 项真实原料索引（对齐 AB5 3x3 布局）
        ├── hero-drinks.json          # 首页 5 杯 3D 序列帧元数据（按 id 强绑定）
        ├── glassware.json            # 21 款杯型结构化知识库（18/21 关联真实酒款 id）
        ├── brand-wordmark.svg        # 从 AI 母稿 #01 精确提取的 KyivRegion 矢量字标
        ├── brand-meta.json           # 字标与顶栏排版精确样式参数
        ├── images/thumb/<id>.webp    # 1,215 张 480x480 缩略图（保留统一杯底基线）
        ├── images/full/<id>.webp     # 1,215 张 960x960 详情大图
        ├── hero/<id>/frame-00..39.webp  # 5 杯 x 40 帧 = 200 张 3D 旋转序列帧
        └── glassware/<glassId>.webp  # 21 张 640x640 统一白底杯型图
```

## 2. 知识库产出体积与校验结果（`python scripts/verify-kb.py`：0 错误通过）

| 产出模块 | 数量 / 规格 | 体积 | 校验状态 |
| :--- | :--- | :--- | :--- |
| `cocktails.json` | 1,215 款，0 重复 `id`/`no`，100% 保留封板文案（含 `#020 尼格罗尼`、`#096 阿佩罗橙光`、`#010 大吉利`、`#103 金汤力`），预计算 `childrenIds`（75 母款 / 268 子款） | 2,257.1 KB | PASS |
| 双档 WebP 图库 | `thumb` 1,215 张（480×480, q82）+ `full` 1,215 张（960×960, q86），均保留原 1254×1254 统一杯底基线 | thumb 16.46 MB / full 65.54 MB | PASS（2,430/2,430 PIL 校验通过） |
| `search-index.json` | 1,215 条（三语名 + 别名 + 拼音全拼/首字母 + 英文缩写如 `G&T` + 原料名 + 归一化词元） | 809.0 KB | PASS（12 组必测查询 100% 召回） |
| `ingredients-index.json` | 9 大类（对齐 AB5 三列三行）：38 项 `featured` + 96 项展开原料 = 134 项真实原料 | 107.6 KB | PASS（0 空匹配，全部 `count >= 1`） |
| 首页 5 杯 3D 序列帧 | `gin-tonic` / `negroni` / `cosmopolitan` / `mojito` / `aperol-spritz` 各 40 帧（原 120 帧每 3 帧采样） | 5 张首屏静帧合计 **48.3 KB**（< 100 KB）；全量 200 帧 1.69 MB | PASS（全部绑定封板 `id` 与现代主名） |
| 21 款杯型知识库 | `glassware.json` + 21 张 640×640 WebP 杯图（直接按 AI PDF 精确裁剪框提取） | JSON 13.1 KB / 21 图 239.1 KB | PASS（18/21 绑定真实酒款 `id`；其余 3 款为纯饮威士忌/雪莉/利口酒杯） |
| 自定义矢量字标 | `brand-wordmark.svg` + `brand-meta.json`（提取自 AI Page 1 内嵌 `KyivRegion-Regular`，`509.73×50.67pt`，`#1f2937`） | 4.4 KB | PASS |

## 3. 离线字体子集体积与覆盖率

| 字体文件 | 原始 TTF | 子集 WOFF2 | 压缩率 | 字符覆盖 |
| :--- | :--- | :--- | :--- | :--- |
| `MiSans-Light.woff2` | 7.85 MB | **594.9 KB** | -92.6% | 2,855 字形，覆盖全部 1,215 款 + 21 杯型 + UI 文案 99.96% |
| `MiSans-Regular.woff2` | 7.75 MB | **583.6 KB** | -92.6% | 2,855 字形，覆盖 99.96% |
| `MiSans-Medium.woff2` | 7.73 MB | **582.2 KB** | -92.6% | 2,855 字形，覆盖 99.96% |
| `ZenKakuGothicNew-Light.woff2` | 2.08 MB | **59.6 KB** | -97.2% | 517 字形（拉丁 + 数字 + 标点 + 假名 + 日文酒名汉字 + `・`） |
| `ZenKakuGothicNew-Regular.woff2` | 2.25 MB | **61.2 KB** | -97.3% | 517 字形 |
| `ZenKakuGothicNew-Medium.woff2` | 2.22 MB | **60.7 KB** | -97.3% | 517 字形 |

> 组合字族（`Zen Kaku Gothic New` + `MiSans`）对全站 1,215 款酒款与 21 款杯型文案的综合字符覆盖率为 **100.00%**（缺失 0 字；MiSans 中唯一未含的 `・` U+30FB 已完整收录于首顺位 `Zen Kaku Gothic New` 中）。

## 4. 工程构建与开发服务验证
- `npm run build`（`tsc -b && vite build`）：**0 报错通过**（2.23s，`dist/` 正常产出）。
- `npm run dev` 冒烟校验：Vite 开发服务正常启动，`/`、`/kb/*.json`、`/kb/brand-wordmark.svg`、`/fonts/*.woff2` 全部返回 `HTTP 200`。
- 给阶段 2/3 的类型提示：`cocktails.json` 中 `parentId`（947 条）、`storyYear`（945 条）、`source`（775 条）可能为 `null`，已在 `src/types/kb.ts` 精确标注为可空类型。
