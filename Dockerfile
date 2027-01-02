FROM node:24-alpine AS base
WORKDIR /app
COPY --chown=node:node package.json server.mjs ./
COPY --chown=node:node bot/ ./bot/
COPY --chown=node:node web/ ./web/
COPY --chown=node:node assets/avatar.jpg ./assets/avatar.jpg
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
EXPOSE 3000
CMD ["node", "server.mjs"]

FROM base AS test
COPY --chown=node:node test/ ./test/
RUN node test/bot.test.mjs

FROM base AS production
