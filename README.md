# NVIDIA Anthropic Proxy

[中文文档](README_CN.md)

A Cloudflare Worker proxy written in TypeScript that enables Claude Code to use NVIDIA NIM API (and other OpenAI-compatible APIs).

- Use NVIDIA NIM open-source models (Llama, Minimax, GLM, DeepSeek, Qwen, etc.) in Claude Code
- Full support for streaming SSE, thinking/`<think>` blocks, tool calls, and multimodal image inputs
- Zero runtime dependencies on Cloudflare's global edge network (TypeScript 7 + Wrangler 4)

![Demo](public/demo.webp)

> **Note:** There is no public hosted instance. Deploy your own Worker with the steps below — it takes about a minute, and your NVIDIA API key stays in your own Cloudflare account.

## Quick Start

### 1. Deploy the Proxy

```bash
git clone https://github.com/evanlong-me/nvidia-anthropic-proxy.git
cd nvidia-anthropic-proxy
npm run setup
npm run deploy
```

**Prerequisites:**

- Node.js >= 22.12.0
- [NVIDIA API Key](https://build.nvidia.com) - Required during `npm run setup`
- Cloudflare account - `npm run setup` will prompt to login on first run (or set `CLOUDFLARE_API_TOKEN` env var for non-interactive use)

After deployment, you'll get a Worker URL: `https://nvidia-anthropic-proxy.xxx.workers.dev`

### 2. Configure Claude Code

Edit `~/.claude/settings.json`:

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

If you configured `AUTH_TOKEN` during `npm run setup`, also set `"ANTHROPIC_API_KEY": "your-auth-token"` (or `"ANTHROPIC_AUTH_TOKEN": "your-auth-token"`) in `env`.

### 3. Start Using

```bash
claude
```

- `/model opus` → minimaxai/minimax-m2.1
- `/model sonnet` → minimaxai/minimax-m2.1
- `/model haiku` → z-ai/glm4.7

## Configuration

| Variable / Secret | Required | Default                               | Description                                              |
| ----------------- | -------- | ------------------------------------- | -------------------------------------------------------- |
| `NVIDIA_API_KEY`  | Yes      | -                                     | Upstream NVIDIA NIM (or OpenAI-compatible) API key       |
| `AUTH_TOKEN`      | No       | -                                     | Optional bearer / `x-api-key` token to protect the proxy |
| `API_BASE_URL`    | No       | `https://integrate.api.nvidia.com/v1` | Optional custom OpenAI-compatible upstream base URL      |

## Supported Models

The proxy uses pass-through mode, supporting all NVIDIA NIM models:

| Model                          | Description                               |
| ------------------------------ | ----------------------------------------- |
| `minimaxai/minimax-m2.1`       | Minimax latest, strong Chinese capability |
| `z-ai/glm4.7`                  | Zhipu GLM4, fast response                 |
| `meta/llama-3.3-70b-instruct`  | Meta Llama 3.3 70B                        |
| `meta/llama-3.1-405b-instruct` | Meta Llama 3.1 405B                       |
| `deepseek-ai/deepseek-r1`      | DeepSeek R1 reasoning model               |
| `qwen/qwen2.5-72b-instruct`    | Alibaba Qwen 2.5                          |

Full list: [build.nvidia.com/models](https://build.nvidia.com/models)

## How It Works

```
Claude Code (Anthropic format)
    ↓
This Proxy (Cloudflare Worker, TypeScript)
    ↓
Format Conversion (Anthropic ↔ OpenAI)
    ↓
NVIDIA NIM API (or custom API_BASE_URL)
```

## Development & Testing

```bash
npm run dev          # Start local server (wrangler dev)
npm run tail         # View real-time logs
npm run typecheck    # Run TypeScript 7 type checker
npm run lint         # Run Biome lint & format check
npm test             # Run Vitest unit & integration tests
npm run check        # Run typecheck, lint, tests, and bundle dry-run
```

Configuration lives in `wrangler.jsonc`, and Worker source code is organized under `src/` (`src/index.ts` entrypoint, `src/converters/`, `src/handlers/`, `src/client/`, `src/types/`, `src/utils/`).

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=evanlong-me/nvidia-anthropic-proxy&type=Date)](https://star-history.com/#evanlong-me/nvidia-anthropic-proxy&Date)

## License

MIT
