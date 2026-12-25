"use strict";

/* Public mode: what changes when the dashboard is hosted on the internet.

   The Hardhat node unlocks ten well-known accounts and accepts admin methods such as
   hardhat_setBalance and hardhat_reset. It must never be reachable from outside. Instead, the
   server exposes /rpc, a filter in front of the node that lets a browser wallet read the chain
   and submit transactions it has already signed with its own key, and nothing else. */

const BLOCKED_METHODS = new Set([
  "eth_sendTransaction",     // would sign with an unlocked demo account
  "eth_sign",
  "eth_signTransaction",
  "eth_signTypedData",
  "eth_signTypedData_v3",
  "eth_signTypedData_v4",
  "eth_coinbase",
  "eth_subscribe",           // not available over HTTP anyway
  "eth_newFilter",           // filters keep state on the node
  "eth_newBlockFilter",
  "eth_newPendingTransactionFilter"
]);

function methodAllowed(method) {
  if (typeof method !== "string") return false;
  if (BLOCKED_METHODS.has(method)) return false;
  return /^(eth|net|web3)_[A-Za-z0-9]+$/.test(method);
}

// A small fixed-window counter per key (an IP address). Memory only, which is enough for one instance.
function limiter({ windowMs, max }) {
  const hits = new Map();
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, entry] of hits) if (entry.start < cutoff) hits.delete(key);
  }, windowMs).unref();
  return (key) => {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now - entry.start >= windowMs) {
      hits.set(key, { start: now, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= max;
  };
}

function rpcProxy(upstreamUrl) {
  const allowRequest = limiter({ windowMs: 60_000, max: 600 });

  const answer = (id, error) => ({ jsonrpc: "2.0", id: id ?? null, error });

  async function forward(payload) {
    const res = await fetch(upstreamUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    return res.json();
  }

  return async (req, res) => {
    if (!allowRequest(req.ip)) {
      return res.status(429).json(answer(null, { code: -32005, message: "Too many requests. Wait a minute." }));
    }
    const body = req.body;
    const calls = Array.isArray(body) ? body : [body];
    if (!calls.length || calls.length > 20 || calls.some((c) => !c || typeof c !== "object")) {
      return res.status(400).json(answer(null, { code: -32600, message: "Invalid request." }));
    }

    try {
      const results = await Promise.all(calls.map(async (call) => {
        if (call.method === "eth_accounts") return { jsonrpc: "2.0", id: call.id ?? null, result: [] };
        if (!methodAllowed(call.method)) {
          return answer(call.id, { code: -32601, message: `${call.method} is not available on this public node.` });
        }
        return forward(call);
      }));
      res.json(Array.isArray(body) ? results : results[0]);
    } catch (_e) {
      res.status(502).json(answer(null, { code: -32603, message: "The chain is not responding." }));
    }
  };
}

module.exports = { methodAllowed, limiter, rpcProxy };
