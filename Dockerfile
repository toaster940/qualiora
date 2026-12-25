FROM mcr.microsoft.com/playwright:v1.64.1-noble
LABEL org.opencontainers.image.title="Qualiora"
WORKDIR /work
COPY package*.json ./
RUN npm ci --include=dev --no-audit --no-fund
COPY . .
ENV CI=1
CMD ["npm", "test", "--", "--grep-invert", "@visual"]
