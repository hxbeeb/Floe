import { borrow, getRemainingCredit } from "./wallet.js";

type LogFn = (message: string) => void;

export function simulateX402Payment(cost: number, log: LogFn) {
  log("Payment triggered");
  log("x402 triggered: Payment Required");
  log("Floe credit line spending USDC...");

  borrow(cost);

  log(`Paid ${cost} simulated USDC`);
  log(`Remaining credit: ${getRemainingCredit()}`);
}

export function ensurePaid(cost: number, log: LogFn) {
  log("API returned simulated HTTP 402 Payment Required");
  simulateX402Payment(cost, log);
  log("Payment accepted; continuing request");
}
