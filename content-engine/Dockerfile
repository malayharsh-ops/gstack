# The engine service that the n8n workflows drive (see n8n/README.md).
# Build from this folder:  docker build -t content-engine .
FROM oven/bun:1
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY --chown=bun:bun . .
RUN mkdir -p /data/runs /app/learnings /app/knowledge && chown -R bun:bun /data /app/learnings /app/knowledge
ENV CE_BACKEND=openrouter CE_RUNS_DIR=/data/runs PORT=8787
USER bun
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD bun -e "fetch('http://127.0.0.1:8787/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["bun", "scripts/serve.ts"]
