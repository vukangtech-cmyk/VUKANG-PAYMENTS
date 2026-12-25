FROM node:22-slim
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# Compile the contract at build time so the server starts without compiling.
RUN npx hardhat compile

ENV PUBLIC_MODE=true \
    NODE_ENV=production \
    PORT=10000 \
    HARDHAT_DISABLE_TELEMETRY_PROMPT=true
EXPOSE 10000

# The server starts its own Hardhat node on 127.0.0.1:8545 inside the container. That port is
# never published; only the dashboard port is, and /rpc filters what a wallet may ask the node.
CMD ["node", "backend/server.js"]
