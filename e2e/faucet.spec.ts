import { expect, test } from "playwright/test";

test("faucet validates addresses and skips funded wallets", async ({ request }) => {
  const invalid = await request.post("/api/faucet", { data: { address: "not-a-wallet" } });
  expect(invalid.status()).toBe(400);

  const funded = await request.post("/api/faucet", {
    data: { address: "E5x8FMqVxjnHnfGgsax7yh3PRCCbFo3rJKbFo4RPq1qd" },
  });
  expect(funded.status()).toBe(200);
  expect(await funded.json()).toMatchObject({ skipped: true });
});
