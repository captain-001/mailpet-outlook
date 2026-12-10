# MailPet can also run on any Node host (Render, Railway, Fly, a school server)
# without Vercel. One process serves the built pane and /api/analyze.
#
#   docker build -t mailpet .
#   docker run -p 8080:8080 -e DEEPSEEK_API_KEY=sk-... mailpet
#
# Node 24 is required at runtime: the server imports the shared TypeScript
# modules directly, and type stripping is stable from 24 onward.

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080 \
    MAILPET_HOST=0.0.0.0
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY --from=build /app/dist ./dist
COPY --from=build /app/api ./api
COPY --from=build /app/src ./src
COPY --from=build /app/scripts ./scripts
EXPOSE 8080
CMD ["node", "--import", "./tools/ts-paths.mjs", "scripts/preview.mjs"]
