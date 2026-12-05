#!/bin/bash
set -euo pipefail

echo "=== Nvidia Anthropic Proxy Setup ==="
echo

# Check npx
if ! command -v npx >/dev/null 2>&1; then
    echo "Error: npx not found. Please install Node.js (>= 22.12.0) first."
    exit 1
fi

# Install dependencies
echo "Installing dependencies..."
npm install

echo

# Ensure Cloudflare login before piping secrets via stdin
if ! npx wrangler whoami >/dev/null 2>&1; then
    echo "Cloudflare not logged in. Opening browser to login..."
    npx wrangler login
    echo
fi

# Configure NVIDIA_API_KEY (required)
echo "Enter your NVIDIA API Key:"
read -r -s NVIDIA_KEY
echo
if [ -z "$NVIDIA_KEY" ]; then
    echo "Error: NVIDIA API Key cannot be empty."
    exit 1
fi
printf '%s' "$NVIDIA_KEY" | npx wrangler secret put NVIDIA_API_KEY

# Configure AUTH_TOKEN (optional)
echo
echo "Enter AUTH_TOKEN to protect your proxy (leave empty to skip):"
read -r -s AUTH_TOKEN
echo
if [ -n "$AUTH_TOKEN" ]; then
    printf '%s' "$AUTH_TOKEN" | npx wrangler secret put AUTH_TOKEN
    echo "AUTH_TOKEN configured."
else
    echo "Skipped AUTH_TOKEN."
fi

echo
echo "=== Setup complete! ==="
echo "Run 'npm run check' to verify types, lint, tests, and bundle"
echo "Run 'npm run dev' to start local development"
echo "Run 'npm run deploy' to deploy to Cloudflare"
