# Questhand

把一门课做成一副卡牌：老师在课程地图上摆好每周、每节课的卡，按节奏发牌；每个学生拿到属于自己的一手牌，答完一张，答案还可以再发出下一张。网站界面是英文的。

线上地址：<https://questhand.com>。版本和每次改动见网站的 `/changelog`（数据在 `lib/version.ts`）。

## 老师

- **课程地图（Map）**：周 → 课 → 卡。卡分两种：
  - **Content**：文字、图片、视频、链接、录音、文件。
  - **Question**：有两种作答方式：
    - **Choices**：一张卡可以放好几道题，题型有单选、多选、投票、Open（学生自己写，老师打 ✓/✗）。
    - **Page**：学生交一份自己做的东西，可以是文字、手绘、录音录像，也可以是 Google 文件。
- **Deal / Hold**：
  - 新卡和改动先放在 Hold 里，点 Deal 才发给学生。已经发出的卡只能 Update 或 Discard。
  - 一张 Question 卡如果没写任何选项、但里面放了东西，发出时会自动变成 Page。
- **卡之间的连线**：一个答案可以连到另一张卡、一节课或一周，学生选了这个答案，就会收到对应的内容。几张卡可以合成一个 **bundle**，像幻灯片一样一张张翻。
- **Students**：
  - 批改学生交上来的作业，给反馈，要求重交。
  - 查看成绩和总评。
  - 管理分组。
  - 讨论区：老师写的开头一帖置顶，下面是学生的回帖。
- **Schedule**：日期挂在每一周上，只在这里设置。
- **Settings**：访问方式（班级码、邀请、加入审批）、证书，以及老师自己的 AI 密钥（Claude、ChatGPT、Gemini）。
- **Library**：模板和收藏的卡，可以分享给别的老师。
- **Google 文件**：链接贴进卡里会直接嵌入，Sheets、Forms、Docs、Slides 和 Drive 都可以。可以设成每个学生做自己的一份；有 Full editor；如果学生可能打不开，会提醒。
- **Olive**（AI 助教）：
  - 打字或语音通话都可以，在任何页面上直接帮老师做事：建课、写卡、发牌、批改、发消息。
  - 用老师自己的 AI 密钥。
  - 改动等老师点确认后才生效，而且从不删除整门课。
- **连接自己的 AI**：在 Settings → Use in Claude or ChatGPT 里，可以把 Claude、ChatGPT 或其他 MCP 应用连到自己的课程（`/api/mcp`，走 OAuth）。

## 学生

- 用邮箱、密码或 Google 账号登录，输入班级码或打开邀请链接加入课程。
- **Today**：今天要做的卡。没打开过的课是一个封好的卡包，撕开才能看到里面的卡。
- **My board**：自己的作品、收到的反馈、进度和证书。

## 示范课

**Questhand 101**（`/teach/demo`）是一门用 Questhand 做的、讲怎么用 Questhand 的课。谁都可以打开，不用登录。

- 内容源文件：`lib/questhand101.json`。
- `scripts/demo-101.mjs` 用它生成示范数据 `lib/demo-seed.json`。
- `scripts/record-101.mjs` 用它录教学短片（存在 `public/samples/q101`）。

## 运行

需要 Node 22.13 以上，因为要用自带的 SQLite。

```bash
npm install
npm run dev
```

打开 <http://localhost:3000>。

- 数据存在 `.data/questhand.db`。
- 上传的文件在本机 `.data/uploads`；如果配置了 Cloudflare R2，就存到 R2。
- 环境变量见 `.env.example`：`PUBLIC_URL`、R2、`GOOGLE_CLIENT_ID`、上传上限等。
- 老师的 AI 密钥不放在这里，而是在网站的 Settings → AI 里填。

`npm run build` 会先跑 `scripts/check-zoom.mjs`：调大字号是靠在 `.qh-page` 上设 CSS zoom 实现的，坐标换算要用 `lib/zoom.ts`，这个检查不通过就不能构建。

注意：这个仓库用的是 Next.js 16，和常见教程差别较大，写代码前先看 `node_modules/next/dist/docs/`（见 `AGENTS.md`）。

## 测试

测试在 `tests/` 下，按改动的部分单独跑，不需要每次全跑。

- 单元测试：`npx tsx tests/<name>.test.ts`
- 浏览器测试（Playwright + Chrome，针对本地运行的网站）：`node tests/e2e-<name>.mjs [baseUrl]`

## 上线

步骤见 [docs/deploy.md](docs/deploy.md)，服务器上用到的文件在 `deploy/`。

- **服务器**：一台 Hetzner 小服务器，网站作为 `questhand.service` 运行，数据库是 SQLite。
- **备份**：Litestream 把数据库每秒备份到 Cloudflare R2。
- **文件**：学生上传的文件由浏览器直接传到 R2，不经过服务器。
- **Cloudflare Tunnel**：
  - 设成 `protocol: http2`、`region: us`（只连美国节点）、`grace-period: 2s`。
  - `tunnel-watchdog.timer` 每 3 分钟检查一次，网站经隧道变慢时，不断线地换一条新隧道。
  - 详细说明见 [deploy/cloudflared-notes.md](deploy/cloudflared-notes.md)。
- **更新网站**：先把代码推送到 GitHub，然后在服务器上运行 `cd /opt/questhand && bash deploy/update.sh`。每次发布：
  - 版本号加 0.0.1；
  - 在 `lib/version.ts` 里写一条更新说明；
  - 发布前备份线上数据库。

## 代码结构

- `lib/types.ts`：数据模型，课程 → 周 → 课 → 卡。
- `lib/kinds.ts`：卡的种类、卡面和发牌规则。
- `lib/held.ts`：Hold 里的卡。
- `lib/grading.ts`：评分。
- `lib/store.ts`：SQLite 存储。
- `components/teacher/`：
  - `Deck.tsx`：地图和发牌；
  - `CourseMap.tsx`：地图本身；
  - `CardEditor.tsx`：卡片编辑窗口；
  - Students、Schedule、Settings 各页。
- `components/student/`：学生端，包括 Today、卡牌详情、作答区、My board。
- `components/cards/`：卡面和媒体，其中 `GoogleFrame.tsx` 负责 Google 文件。
- Olive：
  - `lib/assistants.ts`、`lib/assistantmind.ts`、`lib/assistanttools.ts`：Olive 本身；
  - `app/api/assistants/`：她的接口；
  - `lib/mcp/`：她的工具，也是给外部 AI 用的 MCP 工具。
- `app/api/`：服务器接口，包括课程、登录、上传、收件箱、Google 文件检查、MCP、OAuth。
