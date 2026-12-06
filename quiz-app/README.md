# 答辩刷题网页（Cloudflare 云端版）

随机抽题 → 作答 → 自测对照或 AI 评判 → 结果与历史记录存云端。
**大模型 API Key 只放在服务端 Secret，前端代码里不出现。**

## 一、架构（最简三段）

```
浏览器（静态页面）  ──→  Pages Function（Cloudflare 服务端）  ──→  大模型 API / D1 数据库
   index.html/js        functions/api/judge.js（代理评判，藏 key）    functions/api/records.js（读写记录）
                        functions/api/records.js → D1 绑定名 DB
```

- 前端只请求 `/api/judge`、`/api/records` 两个自己的接口；
- 大模型 key 在服务端 Secret，D1 数据库通过绑定访问，**都不打包进前端**；
- 你电脑关机不影响：页面、接口、数据库都在云上。

## 二、文件结构

```
quiz-app/
├── index.html              # 页面入口
├── css/style.css           # 样式
├── js/
│   ├── questions.js          # 67 题题库（自动生成，勿手改结构）
│   ├── api.js                # 前端接口封装（含本地降级）
│   └── app.js                # 抽题、答题、结果、历史、统计逻辑
├── functions/
│   └── api/
│       ├── judge.js          # 大模型评判代理（藏 LLM key）
│       └── records.js         # D1 记录读写（绑定 DB）
├── schema.sql                # D1 建表脚本
├── wrangler.jsonc            # Pages + D1 绑定配置
├── gen_questions.py          # 从手册 md 重新生成 questions.js
├── .dev.vars.example         # 本地密钥样例（真实 .dev.vars 不提交）
├── package.json
└── .gitignore
```

## 三、部署流程（照着做）

### 第 1 步：注册 Cloudflare
打开 https://dash.cloudflare.com/sign-up ，用邮箱或 GitHub/Google 注册，一般不强制国内手机短信。

### 第 2 步：建 D1 数据库并建表
**方式一：控制台**
1. 左侧 Workers & Pages → D1 SQL Database → Create；命名 `quiz-db`。
2. 进入数据库 → Query，把 `schema.sql` 内容贴进去执行，建出 `quiz_records` 表。

**方式二：命令行**（先 `npm i` 装好 wrangler）

```bash
npx wrangler d1 create quiz-db
# 把返回的 database_id 填进 wrangler.jsonc 的 database_id
npx wrangler d1 execute quiz-db --remote --file=./schema.sql
```

### 第 3 步：部署 Pages
**方式一：命令行（最快）**

```bash
npm i
npx wrangler pages deploy .
```

**方式二：Git 连接**：把目录推到 GitHub，在 Cloudflare Pages 导入仓库，构建命令留空、输出目录填 `/`。

### 第 4 步：确认 D1 绑定
Pages 项目 → Settings → Bindings → D1 database：
- 变量名 **`DB`**（必须和代码里一致）；
- 选择上一步的 `quiz-db`。
> 用 wrangler.jsonc 部署时，`d1_databases` 里已声明 `binding: DB`；若控制台里看不到绑定，再手动补一次。

### 第 5 步：配大模型 Secret
Pages 项目 → Settings → Variables and Secrets → Add：

| 变量名 | 类型 | 填什么 |
|---|---|---|
| `LLM_API_KEY` | Secret（加密） | 大模型平台的 API Key |
| `LLM_BASE_URL` | 普通变量 | 默认 `https://api.deepseek.com/v1`，换模型再改 |
| `LLM_MODEL` | 普通变量 | 默认 `deepseek-chat` |

保存后重新部署一次（或在部署页 Redeploy）让变量生效。

### 第 6 步：本地预览（可选）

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

## 五、安全要点（务必遵守）

1. **不要**把 `LLM_API_KEY` 写进 `js/` 里任何前端文件；
2. 真实 `.dev.vars` 不提交 Git（已在 `.gitignore` 忽略）；
3. D1 只通过服务端 `env.DB` 绑定访问，前端不直连数据库；
4. 当前是个人自用，接口没加访问口令；**如果要公开分享**，在 `functions/api/` 里加一个简单口令校验（请求头带固定口令，后端比对 Secret），避免被刷接口。

## 六、更新题库

手册 md 改完后，重新生成题库：

```bash
cd quiz-app
python3 gen_questions.py
```

## 七、注意

- Cloudflare 节点在国内访问可能时快时慢；如果长期打不开或延迟很高，再考虑迁到国内云（腾讯云开发 CloudBase 等），前端页面不用改，只换 `functions/` 两个文件。
- D1 免费额度对个人刷题记录绰绰有余。

## 八、还没做、可后续加

- 语音输入作答（浏览器语音转文字）；
- 按薄弱分组/★题优先推题；
- 掌握度曲线、错题间隔重复提醒；
- 导出历史记录 JSON 备份。
