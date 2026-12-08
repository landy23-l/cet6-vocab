# CET-6 速刷词卡（电脑端 + 手机端云端实时同步）

支持离线速刷与跨端实时同步的六级核心词库与同义替换网页应用，可直接托管在 **GitHub Pages** 上通过手机和电脑随时随地访问。

## 功能概览
- **单词速刷（1,390 词）**：超高频 198 词、高频 751 词、中频 341 词、精讲拓展 100 词（Day 1–10），支持点击翻面、音标/例句/辨析/搭配与自适应间隔调度（知道 / 模糊 / 忘记）。
- **同义替换（149 组）**：分 6 大场景，内置「闪卡速记（正/反向抽测）」与「遮罩自测表」，支持点击任意英文表达单独朗读。
- **电脑 + 手机实时双向共享**：基于 GitHub 私人 Gist，支持自动推送、前台增量拉取（ETag 省流）、按时间戳字段级无损合并，以及电脑端本地生成二维码让手机扫码一键绑定。
- **手机端 PWA**：浏览器打开后选择「添加到主屏幕」，即可全屏使用并离线缓存词库。

## 2 分钟上线 GitHub Pages
1. 登录 GitHub，点击右上角 `+` → `New repository`，新建仓库（如 `cet6-vocab`），设为 Public（免费版 GitHub Pages 需公开仓库；你的同步进度保存在**私密 Gist** 中，不会暴露在仓库里）。
2. 在本目录打开终端运行：
   ```bash
   git remote add origin https://github.com/<你的用户名>/cet6-vocab.git
   git branch -M main
   git push -u origin main
   ```
3. 打开仓库页面 `Settings` → `Pages` → `Build and deployment` 选择 `Deploy from a branch`，分支选 `main` / `/(root)`，点击 Save。约 1 分钟后即可获得永久公网链接 `https://<你的用户名>.github.io/cet6-vocab/`。
