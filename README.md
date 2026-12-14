# Personal Toolbox 个人工具箱

Personal Toolbox 是一组放在浏览器里的小工具，用来处理日常的小事：对比文本、清理文字、PDF 转 Word、比较银行汇率。

打开就能用，不需要注册登录。**在线地址：[personal-toolbox-one.vercel.app](https://personal-toolbox-one.vercel.app)**

## 功能一览

| 分类 | 工具 | 作用 |
| --- | --- | --- |
| 文本处理 | 文本对比 | 找出两段文字之间新增、删除和修改的内容 |
| 文本处理 | 文本清理 | 整理从 PDF、Markdown 或普通文本里复制出来的文字 |
| 文档转换 | PDF 转 Word | 把 PDF 变成可以编辑的 Word 文档 |
| 金融工具 | 汇率比较 | 在一个页面里比较五家银行的外汇牌价 |

## 工具介绍

### 文本对比

把旧稿和新稿放在一起，一眼看出改了哪里。

新增、删除、修改的内容用不同的颜色标出，修改的部分可以精确到字。可以选择忽略行尾空格和空行，免得格式上的差异干扰对比，也可以只看有差异的部分。

适合核对文章的修订，或者比较合同、方案的前后版本。

### 文本清理

三个小工具，用法都一样：把文字粘贴进来，点一下，再把结果复制走。

- **PDF 复制文本清理**：从 PDF 里复制出来的文字，经常断行错乱，字与字之间还夹着奇怪的空格。粘贴进来，一键还原成正常的段落和列表。
- **Markdown 格式清理**：把 Markdown 文档变成干净的纯文本，粘贴到 Word 或邮件里不会再出现井号、星号这些符号。可以选择保留链接地址，或者给标题加上章节编号。
- **文本规范化**：统一中英文之间的空格、标点前后的空格、全角和半角字符，让中英混排的文字格式整齐。它还有一个“中文出版规范”模式，按照《中文出版物夹用英文的编辑规范》处理标点和数字。

### PDF 转 Word

上传一份 PDF，下载一份可以继续编辑的 Word 文档。

如果是扫描件，或者 PDF 里是图片，勾选“文字识别”就能把里面的文字识别出来。

目前支持 3 MB 以内、100 页以内的文件，加密的 PDF 暂时不支持。

### 汇率比较

换汇之前，先看看哪家银行的价格更合适。

页面上并排列出中国银行、工商银行、建设银行、农业银行、招商银行五家银行的现汇和现钞买入、卖出价，以及市场参考汇率，并标注各家报价的更新时间。

支持美元、欧元、英镑、日元、澳元等 14 种常见外币。页面上的价格是各银行公开的报价，仅供参考，实际成交价格以银行网点或手机银行显示的为准。

## 数据与隐私

- 文本对比和文本清理完全在浏览器里完成，内容不会上传到任何服务器。
- PDF 转 Word 需要把文件上传到服务器处理，文件只用于这一次转换，不会被保存。
- 网站只会在浏览器里记住两项偏好：主题（浅色或深色）和最近使用的工具。

## 技术栈

- **前端**：Vue 3、TypeScript、Vite、Vue Router
- **后端**：Python、FastAPI
- **测试**：Vitest（前端）、pytest（后端）
- **部署**：Vercel

## 目录结构

项目分为前端和后端两部分。前端的每个工具、后端的每个功能都是一个独立的模块，模块之间互不引用。新增一个工具，只需要加一个目录，再注册一下路由。

```text
personal-toolbox/
├── frontend/                          # 前端
│   ├── src/
│   │   ├── app/                       # 应用层：把各个工具组装成一个网站
│   │   │   ├── router/                #   路由，决定每个地址对应哪个页面
│   │   │   ├── views/                 #   全局页面：首页、开发日志、404
│   │   │   ├── tools.ts               #   工具清单：名称、分类、简介
│   │   │   ├── recentTool.ts          #   “最近使用”的记录逻辑
│   │   │   └── developmentLog.ts      #   开发日志的内容
│   │   ├── tools/                     # 工具层：一个目录是一个工具，彼此独立
│   │   │   ├── text-compare/          #   文本对比
│   │   │   ├── text-cleaner/          #   文本清理的入口页
│   │   │   ├── pdf-text-cleaner/      #   PDF 复制文本清理
│   │   │   ├── markdown-text-cleaner/ #   Markdown 格式清理
│   │   │   ├── text-normalizer/       #   文本规范化
│   │   │   ├── pdf-to-word/           #   PDF 转 Word：页面和接口调用
│   │   │   └── exchange-rate/         #   汇率比较：页面和接口调用
│   │   ├── shared/                    # 公共层：多个工具共用的基础能力
│   │   │   ├── components/            #   统一的页面布局组件
│   │   │   ├── storage/               #   浏览器本地偏好的保存
│   │   │   ├── text/                  #   字符数、行数统计等文本函数
│   │   │   └── theme/                 #   浅色和深色主题切换
│   │   ├── assets/                    # 全局样式和主题变量
│   │   ├── App.vue                    # 网站外壳：顶栏、导航、主题
│   │   └── main.ts                    # 前端启动入口
│   ├── index.html
│   ├── vite.config.ts                 # 构建配置；开发时把 /api 请求转发给后端
│   └── package.json
│
├── backend/                           # 后端
│   ├── app/
│   │   ├── main.py                    # 服务入口：创建应用，挂载各个功能的接口
│   │   ├── exchange_rate/             # 汇率比较
│   │   │   ├── banks/                 #   各家银行数据的解析规则
│   │   │   ├── clients.py             #   向银行网站发起请求
│   │   │   ├── bank_cache.py          #   银行报价的缓存
│   │   │   ├── service.py             #   汇总五家银行的报价和市场参考汇率
│   │   │   └── api.py                 #   接口
│   │   └── pdf_to_word/               # PDF 转 Word
│   │       ├── api.py                 #   接口：接收上传的文件
│   │       ├── service.py             #   检查文件，安排转换流程
│   │       ├── converter.py           #   把 PDF 转成 Word
│   │       ├── ocr.py                 #   识别扫描页上的文字
│   │       ├── font_normalizer.py     #   处理转换后的字体
│   │       └── runtime.py             #   转换任务的执行和排队
│   ├── tests/                         # 测试，目录和 app/ 下的功能一一对应
│   ├── spikes/                        # 调研脚本：记录数据来源和效果验证过程，不参与线上运行
│   └── requirements.txt
│
├── docs/
│   ├── features/                      # 各功能的设计说明
│   └── agent-workflows/               # 和 AI 协作开发时的工作流程
│
├── start.bat                          # Windows 下一键启动前后端
├── vercel.json                        # 部署配置
├── AGENTS.md                          # 项目开发规范
└── README.md
```

## 本地运行

需要 Node.js `^22.18.0` 或 `>=24.12.0`，以及 Python 3。

### 一键启动（Windows）

按下面的步骤完成首次安装之后，双击 `start.bat`，它会同时启动前后端，并自动打开浏览器。

### 首次安装和手动启动

1. 启动后端：

   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```

2. 另开一个终端，启动前端：

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

3. 打开 `http://localhost:5173`。

### 配置项

下面三项都是可选的，不配置也能正常运行。

| 配置项 | 说明 |
| --- | --- |
| `CURRENCYBEACON_API_KEY` | 获取市场参考汇率用的密钥。不配置的话，汇率比较页面只显示银行报价 |
| `FRONTEND_ORIGIN` | 允许访问后端的前端地址，默认是 `http://localhost:5173` |
| `VITE_API_BASE_URL` | 前端请求的后端地址，默认是同源的 `/api` |

## 测试

```powershell
# 后端
cd backend
.\.venv\Scripts\python.exe -m pytest tests -v

# 前端
cd frontend
npm test
npm run lint
npm run type-check
npm run build
```

## 相关文档

- [开发规范](AGENTS.md)
- [后端说明](backend/README.md)
- [文本对比设计说明](docs/features/text-compare.md)
- [文本清理设计说明](docs/features/text-cleaner.md)
- [汇率比较设计说明](docs/features/exchange-rate.md)
