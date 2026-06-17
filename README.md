# VectorEngine Image Studio

`VectorEngine Image Studio` 是一个基于 `Vue 3 + Express + Electron` 的桌面图片工作台，用于通过 VectorEngine 兼容接口调用 GPT 与 Banana 图像模型，完成文生图和图片编辑。

## 项目简介

这个项目主要面向需要快速测试图片模型接口、管理本地生成结果、并打包给其他人直接使用的场景。

它具备这些特点：

- 桌面端直接运行，无需用户单独安装 Node.js
- 支持 `GPT` 和 `Banana` 两类图像服务
- 支持文生图和图片编辑两种模式
- 支持本地保存返回图片与 `createdId`
- 支持打包为 Windows 便携版 `.exe`

## 已支持的模型

### GPT

- `gpt-image-1`
- `gpt-image-2`
- `gpt-image-2-all`

### Banana

- `gemini-3-pro-image`
- `gemini-3.1-flash-image`
- `gemini-3.1-flash-image-preview`
- `gemini-3-pro-image-preview`

## 功能说明

### 1. 提供方切换

前端支持在 `GPT` 和 `Banana` 之间切换，并根据不同提供方自动展示对应模型和参数。

### 2. 文生图

支持输入提示词并直接调用图像生成接口。

### 3. 图片编辑

- GPT 编辑模式支持参考图上传
- GPT 支持 Mask 上传、预览和删除
- Banana 编辑模式支持参考图上传、预览和删除
- GPT 编辑模式最多支持 `16` 张参考图，每张不超过 `50MB`
- Banana 编辑模式最多支持 `5` 张参考图

### 4. 图片结果保存

后端会保存：

- 接口返回图片
- 对应的 `createdId`
- 最近历史记录

### 5. Windows 桌面打包

项目已经支持通过 Electron 打包为 Windows 便携版可执行文件，方便分发给其他人直接使用。

## 接口说明

### GPT 文生图

- 请求地址：`https://api.vectorengine.ai/v1/images/generations`

### GPT 图片编辑

- 请求地址：`https://api.vectorengine.ai/v1/images/edits`

### Banana 文生图 / 图片编辑

- 请求地址格式：
  `https://api.vectorengine.ai/v1beta/models/{model}:generateContent`

其中 `{model}` 会根据你在页面中选择的 Banana 模型自动变化。

## 目录结构

```text
.
├─ electron/                 Electron 主进程
├─ server/                   Express 后端
│  └─ storage/               本地图片和历史记录存储
├─ src/                      Vue 3 前端
├─ buildResources/           打包图标等资源
├─ .github/workflows/        GitHub Actions 自动发布
├─ package.json
└─ README.md
```

## 本地开发

### 安装依赖

```bash
npm install
```

### 启动开发环境

```bash
npm run dev
```

### 启动 Electron 调试

```bash
npm run electron:dev
```

## 打包发布

### 本地打包 Windows 便携版

```bash
npm run dist:win
```

打包产物默认输出到：

```text
release/
```

## GitHub 自动发布流程

仓库已经配置 GitHub Actions，可实现自动发版。

### 方式一：手动触发自动发版

在 GitHub 仓库的 `Actions` 页面手动运行 `Prepare Release` 工作流：

- 选择升级类型：`patch` / `minor` / `major`
- 工作流会自动：
  - 更新 `package.json` 和 `package-lock.json` 版本号
  - 自动创建提交
  - 自动创建并推送标签

推送标签后，`Build And Release` 工作流会自动：

- 在 Windows 环境安装依赖
- 构建便携版 `.exe`
- 自动创建 GitHub Release
- 自动上传 `.exe` 附件
- 自动生成 Release 标题和发布说明

### 方式二：手动打 Tag

如果你已经自己改好了版本号，也可以直接：

```bash
git tag v1.0.1
git push origin v1.0.1
```

推送后同样会自动构建并生成 Release。

## 当前发布产物

发布成功后，可在这里查看：

- Releases 页面：`https://github.com/tz121212/xiangliang/releases`
- Actions 页面：`https://github.com/tz121212/xiangliang/actions`

## 注意事项

- `release/`、`dist/`、`node_modules/` 不会提交到 Git 仓库
- API Key 不要写入仓库，建议只在运行时输入
- 本地历史图片和记录会保存在应用存储目录
- 如果需要正式对外分发，建议继续补充应用图标、版权信息和版本管理策略
