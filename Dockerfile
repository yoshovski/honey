FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html ./
COPY fonts ./fonts
COPY css ./css
COPY js ./js
COPY lib ./lib
COPY public ./public
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist ./dist
COPY --from=build /app/public/config/config.json ./public/config/config.json
COPY --from=build /app/lib ./lib
COPY server.mjs entrypoint.sh ./
EXPOSE 4173
HEALTHCHECK CMD wget -q --spider "http://127.0.0.1:${PORT:-4173}/healthz" || exit 1
CMD ["/app/entrypoint.sh"]
