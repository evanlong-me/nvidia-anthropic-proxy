# NVIDIA Anthropic Proxy

[English](README.md)

基于 TypeScript 编写的 Cloudflare Worker 代理，让 Claude Code 使用 NVIDIA NIM API（及其他 OpenAI 兼容 API）的模型。

- 在 Claude Code 中使用 NVIDIA NIM 的开源模型（Llama、Minimax、GLM、DeepSeek、Qwen 等）
- 完整支持流式 SSE、thinking/`<think>` 推理块、工具调用以及多模态图片输入
- 零运行时依赖，基于 TypeScript 7 + Wrangler 4，借助 Cloudflare 全球边缘网络低延迟访问

![Demo](public/demo.webp)

> **注意：** 本项目不提供公共托管服务。请按下面的步骤自行部署（约一分钟），NVIDIA API Key 只保存在你自己的 Cloudflare 账户中。

## 快速开始

### 1. 部署代理

```bash
git clone https://github.com/evanlong-me/nvidia-anthropic-proxy.git
cd nvidia-anthropic-proxy
npm run setup
npm run deploy
```

**准备工作：**

- Node.js >= 22.12.0
- [NVIDIA API Key](https://build.nvidia.com) - 在 `npm run setup` 时输入
- Cloudflare 账户 - 首次 `npm run setup` 时会提示登录（或设置 `CLOUDFLARE_API_TOKEN` 环境变量以非交互方式使用）

部署成功后会显示 Worker 地址：`https://nvidia-anthropic-proxy.xxx.workers.dev`

### 2. 配置 Claude Code

编辑 `~/.claude/settings.json`：

```json
{
  "env": {
    "ANTHROPIC_BASE_URL": "https://nvidia-anthropic-proxy.xxx.workers.dev",
    "ANTHROPIC_DEFAULT_OPUS_MODEL": "minimaxai/minimax-m2.1",
    "ANTHROPIC_DEFAULT_SONNET_MODEL": "minimaxai/minimax-m2.1",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL": "z-ai/glm4.7"
  }
}
```

如果在 `npm run setup` 时设置了 `AUTH_TOKEN`，请在 `env` 中补充 `"ANTHROPIC_API_KEY": "your-auth-token"`（或 `"ANTHROPIC_AUTH_TOKEN": "your-auth-token"`）。

### 3. 开始使用

```bash
claude
```

- `/model opus` → minimaxai/minimax-m2.1
- `/model sonnet` → minimaxai/minimax-m2.1
- `/model haiku` → z-ai/glm4.7

## 环境变量与 Secrets

| 变量 / Secret    | 必需 | 默认值                                | 说明                                               |
| ---------------- | ---- | ------------------------------------- | -------------------------------------------------- |
| `NVIDIA_API_KEY` | 是   | -                                     | 上游 NVIDIA NIM（或 OpenAI 兼容 API）密钥          |
| `AUTH_TOKEN`     | 否   | -                                     | 可选客户端鉴权令牌（支持 `x-api-key` 或 `Bearer`） |
| `API_BASE_URL`   | 否   | `https://integrate.api.nvidia.com/v1` | 可选自定义 OpenAI 兼容上游接口基地址               |

## 支持的模型

代理透传模式，支持 NVIDIA NIM 所有模型：

| 模型                           | 说明                         |
| ------------------------------ | ---------------------------- |
| `minimaxai/minimax-m2.1`       | Minimax 最新模型，中文能力强 |
| `z-ai/glm4.7`                  | 智谱 GLM4，快速响应          |
| `meta/llama-3.3-70b-instruct`  | Meta Llama 3.3 70B           |
| `meta/llama-3.1-405b-instruct` | Meta Llama 3.1 405B          |
| `deepseek-ai/deepseek-r1`      | DeepSeek R1 推理模型         |
| `qwen/qwen2.5-72b-instruct`    | 阿里通义千问 2.5             |

完整列表：[build.nvidia.com/models](https://build.nvidia.com/models)

## 工作原理

```
Claude Code (Anthropic 格式)
    ↓
本代理 (Cloudflare Worker, TypeScript)
    ↓
格式转换 (Anthropic ↔ OpenAI)
    ↓
NVIDIA NIM API (或自定义 API_BASE_URL)
```

## 本地开发与测试

```bash
npm run dev          # 启动本地开发服务器 (wrangler dev)
npm run tail         # 查看实时日志
npm run typecheck    # 运行 TypeScript 7 类型检查
npm run lint         # 运行 Biome 检查与格式校验
npm test             # 运行 Vitest 单元测试与集成测试
npm run check        # 运行完整检查 (typecheck + lint + test + build:check)
```

Worker 配置位于 `wrangler.jsonc`，源码按模块组织在 `src/` 下（入口 `src/index.ts`，以及 `src/converters/`、`src/handlers/`、`src/client/`、`src/types/`、`src/utils/`）。

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=evanlong-me/nvidia-anthropic-proxy&type=Date)](https://star-history.com/#evanlong-me/nvidia-anthropic-proxy&Date)

## 许可证

MIT
