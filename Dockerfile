FROM node:22-alpine
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3004 \
    BIND_HOST=0.0.0.0

COPY package.json ./package.json
COPY node_modules ./node_modules
COPY dist ./dist
COPY dist-server ./dist-server
COPY public ./public
COPY db ./db

RUN mkdir -p /app/data && chown -R node:node /app/data

USER node
EXPOSE 3004

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3004) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist-server/server.mjs"]
