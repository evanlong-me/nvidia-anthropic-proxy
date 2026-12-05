# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

## 项目概述

基于 TypeScript 7 与 Wrangler 4 构建的 Cloudflare Worker 代理，让 OpenAI 兼容 API（如 NVIDIA NIM）支持 Anthropic API 格式。零运行时依赖，纯原生 Fetch API 实现。

## 环境要求

- Node.js >= 22.12.0

## 命令

```bash
npm run setup        # 安装依赖并配置 Cloudflare Secrets
npm run dev          # 本地开发 (wrangler dev)
npm run deploy       # 部署到 Cloudflare
npm run tail         # 查看实时日志
npm run typecheck    # TypeScript 7 类型检查 (tsc --noEmit)
npm run lint         # Biome 代码检查与格式校验
npm run lint:fix     # Biome 自动修复并格式化
npm test             # 运行 Vitest 单元测试与集成测试
npm run build:check  # Wrangler 打包干跑检查
npm run check        # 运行完整检查 (typecheck + lint + test + build:check)
```

## 架构

模块化 TypeScript Worker（入口 `src/index.ts`，配置 `wrangler.jsonc`）：

- `src/index.ts` - Worker 入口、CORS 预检、路由分发、统一错误处理
- `src/types/` - 环境绑定 (`env.ts`)、Anthropic (`anthropic.ts`) 与 OpenAI (`openai.ts`) 类型定义
- `src/utils/http.ts` - JSON/错误响应构造、常量时间 `AUTH_TOKEN` 鉴权
- `src/client/upstream.ts` - 上游 OpenAI 兼容 API HTTP 客户端
- `src/converters/` - `think.ts`（零延迟 `<think>` 状态机）、`request.ts`（校验与请求转换）、`response.ts`（非流式响应转换）、`stream.ts`（Anthropic SSE 编码器）
- `src/handlers/` - `messages.ts` (`POST /v1/messages`)、`models.ts` (`GET /v1/models`)
- `tests/` - Vitest 测试套件

路由：

- `POST /v1/messages` → `/chat/completions`
- `GET /v1/models` → `/models`
- `GET /health` | `GET /`

## 环境变量 / Cloudflare Secrets

- `NVIDIA_API_KEY` - 必需（Secret），NVIDIA NIM 或兼容 API 的密钥
- `AUTH_TOKEN` - 可选（Secret），用于保护代理端点（健康检查与 CORS 预检除外）
- `API_BASE_URL` - 可选（环境变量），自定义 OpenAI 兼容 API 基地址（默认 `https://integrate.api.nvidia.com/v1`）

## coding agents 配置

`~/.claude/settings.json`:

```json
{
  "env": {
    "ANTHROPIC_BASE_URL": "https://你的worker地址.workers.dev",
    "ANTHROPIC_DEFAULT_OPUS_MODEL": "minimaxai/minimax-m2.1",
    "ANTHROPIC_DEFAULT_SONNET_MODEL": "minimaxai/minimax-m2.1",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL": "z-ai/glm4.7"
  }
}
```
