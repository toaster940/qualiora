FROM node:24-bookworm-slim
LABEL org.opencontainers.image.title="Qualiora booking services"
WORKDIR /work
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY tsconfig.json ./
COPY lab/api.ts lab/server.ts ./lab/
COPY qa/*.ts qa/tsconfig.json ./qa/
ENV QA_HOST=0.0.0.0
