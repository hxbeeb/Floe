import { callPaidAPI } from "./paidApi.js";
import {
  checkCreditStatus,
  manualMatchCredit,
  requestCredit
} from "./floe.js";
import { createStepLogger } from "./logger.js";
import { getRemainingCredit, wallet } from "./wallet.js";
import type { AgentCircuit, AgentTaskResponse, CreditRequest } from "./types.js";

const LOW_CREDIT_THRESHOLD = 5;

function interpretTask(task: string, log: (message: string) => void): AgentCircuit {
  const normalized = task.toLowerCase();

  log("Step 1: Interpret task");

  if (normalized.includes("loop") || normalized.includes("multiple")) {
    log("Step 2: Decide which API to call: paid API with loop circuit");
    return "loop";
  }

  if (
    normalized.includes("borrow") ||
    normalized.includes("loan") ||
    normalized.includes("credit line") ||
    normalized.includes("floe")
  ) {
    log("Step 2: Decide which API to call: Floe credit-line circuit");
    return "credit-line";
  }

  if (
    normalized.includes("credit") ||
    normalized.includes("budget") ||
    normalized.includes("safe")
  ) {
    log("Step 2: Decide which API to call: paid API with credit-check circuit");
    return "credit-check";
  }

  log("Step 2: Decide which API to call: paid API with single-call circuit");
  return "single";
}

async function runSingleCall(task: string, log: (message: string) => void) {
  log("Circuit 1: Single API call");
  const paidResult = await callPaidAPI(task, log);
  return paidResult.response;
}

function createCreditRequestFromTask(task: string): CreditRequest {
  const amountMatch = task.match(/\$?([0-9][0-9,]*(?:\.[0-9]+)?)(?:\s*)?(?:usdc|usd|\$)?/i);
  const principal = amountMatch
    ? Math.min(Number(amountMatch[1].replaceAll(",", "")), 5_000)
    : 5_000;

  return {
    principal,
    collateralAsset: task.toLowerCase().includes("btc") ? "cbBTC" : "WETH",
    collateralAmount: task.toLowerCase().includes("btc") ? 0.1 : 1.5,
    maxAprBps: 1_200,
    durationDays: task.toLowerCase().includes("14") ? 14 : 30
  };
}

async function runCreditLine(task: string, log: (message: string) => void) {
  log("Circuit 4: Request Floe working capital");

  const request = createCreditRequestFromTask(task);
  log(
    `Requesting ${request.principal} USDC for ${request.durationDays} days against ${request.collateralAmount} ${request.collateralAsset}`
  );

  const offers = requestCredit(request);
  log(`Found ${offers.length} compatible lend offer(s)`);

  if (offers.length === 0) {
    throw new Error("No compatible Floe lend offers found.");
  }

  const bestOffer = offers[0];
  log(`Selected ${bestOffer.id} at ${bestOffer.aprBps / 100}% APR`);

  const loan = manualMatchCredit(bestOffer.id, request);
  const status = checkCreditStatus(loan.id);

  log(`Loan created: ${loan.id}`);
  log(`USDC transferred to agent wallet: ${loan.principal}`);
  log(`Credit health: ${status.health}; ${status.daysToMaturity} day(s) to maturity`);

  return `Opened ${loan.principal} USDC Floe credit line at ${loan.aprBps / 100}% APR.`;
}

async function runCreditCheck(task: string, log: (message: string) => void) {
  log("Circuit 2: Check remaining credit before calling");
  log("Checking credit");
  log(`Remaining credit: ${getRemainingCredit()}`);

  if (getRemainingCredit() <= 0) {
    throw new Error("No remaining credit. API call blocked.");
  }

  const paidResult = await callPaidAPI(task, log);
  return paidResult.response;
}

async function runLoop(task: string, log: (message: string) => void) {
  log("Circuit 3: Multiple API calls in loop");

  const responses: string[] = [];
  for (let index = 1; index <= 3; index += 1) {
    log("Checking credit");
    log(`Remaining credit: ${getRemainingCredit()}`);

    if (getRemainingCredit() <= LOW_CREDIT_THRESHOLD) {
      log(`Credit low; stopping loop before call ${index}`);
      break;
    }

    const paidResult = await callPaidAPI(`${task} | loop call ${index}`, log);
    responses.push(`Call ${index}: ${paidResult.response}`);
  }

  if (responses.length === 0) {
    return "No API calls were made because credit was too low.";
  }

  return responses.join("\n");
}

export async function runAgentTask(task: string): Promise<AgentTaskResponse> {
  const { steps, log } = createStepLogger();
  const startingCreditUsed = wallet.used;

  log("Agent received task");
  log(`Task: ${task}`);

  const circuit = interpretTask(task, log);

  try {
    let result: string;

    if (circuit === "credit-line") {
      result = await runCreditLine(task, log);
    } else if (circuit === "loop") {
      result = await runLoop(task, log);
    } else if (circuit === "credit-check") {
      result = await runCreditCheck(task, log);
    } else {
      result = await runSingleCall(task, log);
    }

    return {
      result,
      creditUsed: wallet.used - startingCreditUsed,
      remainingCredit: getRemainingCredit(),
      steps
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown agent error.";
    log(`Agent blocked: ${message}`);

    return {
      result: message,
      creditUsed: wallet.used - startingCreditUsed,
      remainingCredit: getRemainingCredit(),
      steps
    };
  }
}
