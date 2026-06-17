# VectorEngine Image Studio

一个基于 Vue 3 + Express + Electron 的图片生成工具，支持通过 VectorEngine 兼容接口调用 GPT 和 Banana 图像模型。

## 功能特性

- 支持 `GPT` 和 `Banana` 两种提供方切换
- 支持文生图和图片编辑模式
- 支持 `gpt-image-1`、`gpt-image-2`、`gpt-image-2-all`
- 支持 `gemini-3-pro-image`、`gemini-3.1-flash-image`、`gemini-3.1-flash-image-preview`、`gemini-3-pro-image-preview`
- 支持上传参考图、Mask 预览和删除
- 自动保存返回图片和对应的 `createdId`
- 支持打包为 Windows 便携版 `.exe`

## 技术栈

- 前端：Vue 3 + Vite
- 后端：Express
- 桌面打包：Electron + electron-builder

## 本地开发

安装依赖：

```bash
npm install
```

启动开发环境：

```bash
npm run dev
```

如果需要本地 Electron 调试：

```bash
npm run electron:dev
```

## 打包 Windows 便携版

```bash
npm run dist:win
```

打包完成后，产物默认输出到：

```text
release/
```

## 自动发布 GitHub Release

仓库已配置 GitHub Actions：

- 当推送 `v*` 标签时，会自动在 Windows Runner 上打包
- 自动生成 GitHub Release
- 自动上传 Windows 便携版 `.exe` 到 Release 附件

例如：

```bash
git tag v1.0.0
git push origin v1.0.0
```

## 注意事项

- `release/`、`dist/`、`node_modules/` 不会提交到 Git 仓库
- API Key 不应写入代码仓库，建议仅在运行时输入
- 本地图片历史默认保存在应用存储目录中
