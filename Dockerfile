# The chat server with the widget and the inbox built in. Railway finds this file by itself.
FROM node:22-slim AS build
WORKDIR /app
COPY server/package.json server/package-lock.json server/
COPY widget/package.json widget/package-lock.json widget/
RUN npm --prefix server ci && npm --prefix widget ci
COPY server server
COPY widget widget
RUN npm --prefix widget run build && npm --prefix server run build && npm --prefix server prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app/server
COPY --from=build /app/server/package.json ./
COPY --from=build /app/server/node_modules node_modules
COPY --from=build /app/server/dist dist
COPY --from=build /app/widget/dist /app/widget/dist
USER node
CMD ["node", "dist/index.js"]
