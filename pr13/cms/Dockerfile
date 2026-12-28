FROM node:22-bookworm-slim
WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN mkdir -p public/uploads && npm run build

EXPOSE 1337
CMD ["npm", "run", "start"]