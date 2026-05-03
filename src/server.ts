import "dotenv/config";
import express from "express";
import { runAgentTask } from "./agent.js";
import {
  checkCreditStatus,
  getIntentBook,
  getLoans,
  manualMatchCredit,
  renewCreditLine,
  repayCredit,
  requestCredit
} from "./floe.js";
import { getWalletStatus, repay } from "./wallet.js";
import type { AgentTaskRequest, CreditRequest, RenewCreditLineRequest } from "./types.js";

const app = express();
const port = Number(process.env.PORT ?? 3000);

app.use(express.json());

app.post("/agent-task", async (req, res) => {
  const { task } = req.body as Partial<AgentTaskRequest>;

  if (!task || typeof task !== "string") {
    return res.status(400).json({
      error: 'Request body must include a string "task".'
    });
  }

  const response = await runAgentTask(task);
  return res.json(response);
});

app.get("/credit-status", (_req, res) => {
  return res.json(getWalletStatus());
});

app.get("/floe/intent-book", (_req, res) => {
  return res.json({
    offers: getIntentBook()
  });
});

app.get("/floe/loans", (_req, res) => {
  return res.json({
    loans: getLoans()
  });
});

app.post("/floe/requestcredit", (req, res) => {
  try {
    const request = req.body as CreditRequest;
    return res.json({
      request,
      offers: requestCredit(request)
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to request credit.";
    return res.status(400).json({ error: message });
  }
});

app.post("/floe/manualmatchcredit", (req, res) => {
  try {
    const { offerId, request } = req.body as {
      offerId?: string;
      request?: CreditRequest;
    };

    if (!offerId || !request) {
      return res.status(400).json({
        error: 'Request body must include "offerId" and "request".'
      });
    }

    const loan = manualMatchCredit(offerId, request);
    return res.json({
      loan,
      wallet: getWalletStatus(),
      status: checkCreditStatus(loan.id)
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to match credit.";
    return res.status(400).json({ error: message });
  }
});

app.get("/floe/checkcreditstatus", (req, res) => {
  try {
    const loanId = typeof req.query.loanId === "string" ? req.query.loanId : undefined;
    return res.json(checkCreditStatus(loanId));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to check credit status.";
    return res.status(404).json({ error: message });
  }
});

app.post("/floe/repaycredit", (req, res) => {
  try {
    const amount = req.body?.amount === undefined ? undefined : Number(req.body.amount);
    const loanId = typeof req.body?.loanId === "string" ? req.body.loanId : undefined;

    if (amount !== undefined && (!Number.isFinite(amount) || amount <= 0)) {
      return res.status(400).json({
        error: '"amount" must be a positive number when provided.'
      });
    }

    return res.json({
      status: repayCredit(amount, loanId),
      wallet: getWalletStatus()
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to repay credit.";
    return res.status(400).json({ error: message });
  }
});

app.post("/floe/renewcreditline", (req, res) => {
  try {
    const request = req.body as RenewCreditLineRequest;
    return res.json({
      renewal: renewCreditLine(request),
      wallet: getWalletStatus()
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to renew credit line.";
    return res.status(400).json({ error: message });
  }
});

app.post("/repay", (req, res) => {
  const amount = Number(req.body?.amount);

  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({
      error: 'Request body must include a positive numeric "amount".'
    });
  }

  repay(amount);
  return res.json(getWalletStatus());
});

app.listen(port, () => {
  console.log(`x402/Floe agent prototype running on http://localhost:${port}`);
});
