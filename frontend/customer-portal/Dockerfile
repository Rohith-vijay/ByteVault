# syntax=docker/dockerfile:1
# Stage 1: build the React/Vite single-page app.
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# The app calls the relative /api/v1 path, so the same build works on any host.
RUN npm run build

# Stage 2: nginx serves the static files and reverse-proxies the API to the gateway,
# so the browser sees one origin (no CORS) and only port 80 is public.
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
