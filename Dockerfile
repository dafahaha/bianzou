# 变奏 · 一台小机器就能跑（家里电脑 / 云主机 / NAS 都行）
FROM node:22-alpine
WORKDIR /app
COPY . .
ENV PORT=8080
EXPOSE 8080
# DeepSeek key 用环境变量给，别打进镜像：-e DEEPSEEK_KEY=sk-xxx
CMD ["node", "server.mjs"]
