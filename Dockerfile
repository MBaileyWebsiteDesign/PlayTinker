# Vibe Code Play site: small production image for Fly.io
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json* ./
RUN apk add --no-cache su-exec
RUN npm ci --omit=dev || npm install --omit=dev
COPY . .
EXPOSE 8080
# Fly mounts the data volume as root. Hand it to the "node" user, then run the site as that user.
CMD ["sh", "-c", "mkdir -p /data && chown -R node:node /data && exec su-exec node node server.js"]
