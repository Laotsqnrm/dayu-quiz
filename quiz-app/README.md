# 答辩刷题网页（Cloudflare Workers 云端版）

随机抽题 → 作答 → 自测对照或 AI 评判 → 结果与历史记录存云端。
**大模型 API Key 只放在服务端 Secret，前端代码里不出现。**

## 一、架构

```
浏览器（静态页面，public/）  ──→  Worker（src/index.js 路由）  ──→  大模型 API / D1 数据库
                                  ├─ /api/judge   评判代理（藏 key）
                                  └─ /api/records D1 记录读写（绑定 DB）
```

- 前端只请求 `/api/judge`、`/api/records` 两个自己的接口；
- 大模型 key 在服务端 Secret，D1 通过绑定访问，**都不打包进前端**；
- 你电脑关机不影响：页面、接口、数据库都在云上。

## 二、文件结构

```
quiz-app/
├── public/                  # 静态前端（会被当成静态资源发布）
│   ├── index.html
│   ├── css/style.css
│   └── js/
│       ├── questions.js     # 67 题题库（自动生成，勿手改结构）
│       ├── api.js            # 前端接口封装（含本地降级）
│       └── app.js           # 抽题、答题、结果、历史、统计逻辑
├── src/                     # Worker 后端
│   ├── index.js             # 入口路由：/api/* 走后端，其余交静态资源
│   ├── judge.js             # 大模型评判代理（藏 LLM key）
│   └── records.js           # D1 记录读写（绑定 DB）
├── schema.sql               # D1 建表脚本
├── wrangler.jsonc           # Worker 入口 + 静态资源目录配置
├── gen_questions.py         # 从手册 md 重新生成 questions.js
├── .dev.vars.example        # 本地密钥样例（真实 .dev.vars 不提交）
├── package.json
└── .gitignore
```

## 三、部署流程

### 第 1 步：注册 Cloudflare
打开 https://dash.cloudflare.com/sign-up ，邮箱或 GitHub/Google 注册，一般不强制国内手机短信。

### 第 2 步：建 D1 数据库并建表
1. 左侧 **Workers & Pages** → **D1 SQL Database** → Create，命名 `quiz-db`。
2. 进入数据库 → Query，把 `schema.sql` 内容贴进去执行，建出 `quiz_records` 表（两条语句建议分开跑）。

### 第 3 步：把代码放到 GitHub 并连接 Cloudflare（本机不装 Node / git）

**A. 上传代码到 GitHub**
1. github.com 注册账号 → 右上角 **+** → **New repository**，名称 `dayu-quiz`，**不要勾** README / .gitignore / license，Create。
2. 进仓库 → **Add file** → **Upload files**，把解压出来的整个 `quiz-app` 文件夹拖进去，**Commit changes**。
   > 上传后仓库里应能看到 `public/`、`src/` 两个文件夹；如果之前传过旧的 `functions/` 文件夹，在网页上点开删掉即可，留着也不会被部署。

**B. 在 Cloudflare 连接仓库**
1. **Workers & Pages** → **Create application** → **Import an existing Git repository**，授权 GitHub 后选中 `dayu-quiz`。
2. 配置页按下表填（对应你截图里的中文版字段）：

| 页面字段 | 填什么 |
|---|---|
| 项目名称（Project name） | `dayu-quiz` |
| 构建命令（Build command） | **留空** |
| 部署命令（Deploy command） | `npx wrangler deploy`（默认值，不用改） |
| 预览命令（Preview command） | `npx wrangler preview`（默认值，不用改） |
| 高级设置 → 路径（Path） | `/`（仓库根目录；静态资源目录已在 `wrangler.jsonc` 里写死为 `public/`） |

3. 点 **Deploy / 保存并部署**，等构建跑完，给出 `*.workers.dev` 网址。以后在 GitHub 网页改文件并 Commit，会自动重新部署。

### 第 4 步：绑定 D1 数据库
Worker 项目 → **Settings（设置）** → **Bindings（绑定）** → D1 database：
- 变量名 **`DB`**（必须和代码里一致）；
- 选择 `quiz-db`。

### 第 5 步：配大模型 Secret
Worker 项目 → **Settings** → **Variables and Secrets（变量和机密）** → Add：

| 变量名 | 类型 | 填什么 |
|---|---|---|
| `LLM_API_KEY` | Secret（加密） | 大模型平台的 API Key |
| `LLM_BASE_URL` | 普通变量 | 默认 `https://api.deepseek.com/v1`，换模型再改 |
| `LLM_MODEL` | 普通变量 | 默认 `deepseek-chat` |

保存后重新部署一次（Redeploy）让变量生效。

### 第 6 步：本地预览（可选，需装 Node）

```bash
npm i
cp .dev.vars.example .dev.vars   # 填好 LLM_API_KEY
npm run dev
```

不接后端也能打开页面自测，记录自动降级存在浏览器本地；接好后端后记录上云。

## 四、评判口径（服务端 Prompt 已写好）

- `correct`：要点基本覆盖、无明显错误；
- `partial`：覆盖大部分；
- `wrong`：偏离或很少覆盖；
- 返回固定 JSON：`verdict / score / missed[] / comment`，前端按字段渲染，不让模型自由发挥。

## 五、安全要点

1. **不要**把 `LLM_API_KEY` 写进 `public/` 里任何前端文件；
2. 真实 `.dev.vars` 不提交 Git（已在 `.gitignore` 忽略）；
3. D1 只通过服务端 `env.DB` 绑定访问，前端不直连数据库；
4. 当前是个人自用，接口没加访问口令；**如果要公开分享**，在 `src/` 里加一个简单口令校验（请求头带固定口令，后端比对 Secret），避免被刷接口。

## 六、更新题库

手册 md 改完后，重新生成题库：

```bash
cd quiz-app
python3 gen_questions.py
```

## 七、注意

- Cloudflare 节点在国内访问可能时快时慢；如果长期打不开或延迟很高，再考虑迁到国内云（腾讯云开发 CloudBase 等），前端页面不用改，只换 `src/` 两个后端文件。
- D1 免费额度对个人刷题记录绰绰有余。

## 八、还没做、可后续加

- 语音输入作答（浏览器语音转文字）；
- 按薄弱分组/★题优先推题；
- 掌握度曲线、错题间隔重复提醒；
- 导出历史记录 JSON 备份。
