FROM node:26-slim

WORKDIR /repo

RUN npm install -g pnpm@12.18.0

COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=@inkwell/collab

ENV NODE_ENV=production

USER node
CMD ["node", "apps/collab/dist/main.js"]