const { expect } = require("chai");
const { methodAllowed, limiter } = require("../backend/publicmode");

describe("Public mode RPC filter", () => {
  it("allows the read and signed-transaction methods a wallet needs", () => {
    for (const m of ["eth_chainId", "eth_call", "eth_getBalance", "eth_getTransactionReceipt", "eth_sendRawTransaction", "net_version", "web3_clientVersion"]) {
      expect(methodAllowed(m), m).to.equal(true);
    }
  });

  it("refuses anything that signs with a node account or changes node state", () => {
    for (const m of ["eth_sendTransaction", "eth_sign", "eth_signTypedData_v4", "hardhat_setBalance", "hardhat_reset", "evm_mine", "debug_traceTransaction", "personal_unlockAccount"]) {
      expect(methodAllowed(m), m).to.equal(false);
    }
  });

  it("refuses malformed method names", () => {
    for (const m of [undefined, null, 42, "", "eth_", "eth_call; hardhat_reset", "../eth_call"]) {
      expect(methodAllowed(m), String(m)).to.equal(false);
    }
  });

  it("limits requests per key within a window", () => {
    const allow = limiter({ windowMs: 60_000, max: 3 });
    expect([allow("a"), allow("a"), allow("a"), allow("a")]).to.deep.equal([true, true, true, false]);
    expect(allow("b")).to.equal(true);
  });
});
