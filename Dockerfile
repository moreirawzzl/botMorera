FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv ffmpeg git ca-certificates fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/yt-dlp && /opt/yt-dlp/bin/pip install --no-cache-dir "yt-dlp[default]" && ln -s /opt/yt-dlp/bin/yt-dlp /usr/local/bin/yt-dlp && yt-dlp --version
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY *.mjs ./
COPY hiyuki ./hiyuki
RUN mkdir -p auth hiyuki/database hiyuki/arquivos/json && chown -R node:node auth hiyuki/database hiyuki/arquivos/json
USER node
CMD ["node", "bot.mjs"]
