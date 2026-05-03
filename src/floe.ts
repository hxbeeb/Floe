import {
  depositCollateral,
  reserveCollateral,
  setCreditLine,
  wallet
} from "./wallet.js";
import type {
  CollateralAsset,
  CreditQuote,
  CreditRequest,
  CreditStatus,
  LendOffer,
  Loan,
  RenewCreditLineRequest
} from "./types.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const LIQUIDATION_THRESHOLD_BPS = 8_500;
const WATCH_THRESHOLD_BPS = 7_500;

const collateralPrices: Record<CollateralAsset, number> = {
  WETH: 4_650,
  cbBTC: 60_000
};

const lendOffers: LendOffer[] = [
  {
    id: "lend-usdc-weth-30d-1050",
    lender: "0xSolverLenderA",
    principal: 5_000,
    aprBps: 1_050,
    durationDays: 30,
    collateralAsset: "WETH",
    minCollateralAmount: 1.5
  },
  {
    id: "lend-usdc-weth-14d-900",
    lender: "0xSolverLenderB",
    principal: 2_500,
    aprBps: 900,
    durationDays: 14,
    collateralAsset: "WETH",
    minCollateralAmount: 0.9
  },
  {
    id: "lend-usdc-cbbtc-30d-800",
    lender: "0xSolverLenderC",
    principal: 4_000,
    aprBps: 800,
    durationDays: 30,
    collateralAsset: "cbBTC",
    minCollateralAmount: 0.09
  }
];

const loans = new Map<string, Loan>();

function roundMoney(value: number) {
  return Number(value.toFixed(2));
}

function calculateInterest(principal: number, aprBps: number, durationDays: number) {
  return roundMoney(principal * (aprBps / 10_000) * (durationDays / 365));
}

function calculateLtvBps(loan: Loan) {
  const collateralValue =
    loan.collateralAmount * collateralPrices[loan.collateralAsset];

  if (collateralValue <= 0) {
    return 10_000;
  }

  return Math.round((loan.principal / collateralValue) * 10_000);
}

function getLoanTotalDue(loan: Loan) {
  return roundMoney(
    loan.principal + calculateInterest(loan.principal, loan.aprBps, loan.durationDays)
  );
}

function toQuote(offer: LendOffer): CreditQuote {
  const estimatedInterest = calculateInterest(
    offer.principal,
    offer.aprBps,
    offer.durationDays
  );

  return {
    ...offer,
    estimatedInterest,
    totalDue: roundMoney(offer.principal + estimatedInterest)
  };
}

export function requestCredit(request: CreditRequest): CreditQuote[] {
  if (
    !request ||
    request.principal <= 0 ||
    request.collateralAmount <= 0 ||
    request.maxAprBps <= 0 ||
    request.durationDays <= 0
  ) {
    throw new Error(
      "Credit request must include principal, collateralAmount, maxAprBps, and durationDays greater than zero."
    );
  }

  return lendOffers
    .filter((offer) => offer.collateralAsset === request.collateralAsset)
    .filter((offer) => offer.principal >= request.principal)
    .filter((offer) => offer.durationDays >= request.durationDays)
    .filter((offer) => offer.aprBps <= request.maxAprBps)
    .filter((offer) => offer.minCollateralAmount <= request.collateralAmount)
    .map(toQuote)
    .sort((left, right) => left.aprBps - right.aprBps);
}

export function manualMatchCredit(offerId: string, request: CreditRequest): Loan {
  const offer = lendOffers.find((candidate) => candidate.id === offerId);

  if (!offer) {
    throw new Error(`No lend offer found for ${offerId}.`);
  }

  const matchingOffers = requestCredit(request);
  const quote = matchingOffers.find((candidate) => candidate.id === offerId);

  if (!quote) {
    throw new Error("Selected lend offer is not compatible with this credit request.");
  }

  reserveCollateral(request.collateralAsset, request.collateralAmount);

  const now = new Date();
  const loan: Loan = {
    id: `loan-${now.getTime()}`,
    offerId,
    borrower: wallet.walletAddress,
    principal: request.principal,
    aprBps: offer.aprBps,
    durationDays: request.durationDays,
    collateralAsset: request.collateralAsset,
    collateralAmount: request.collateralAmount,
    borrowedAt: now.toISOString(),
    maturity: new Date(now.getTime() + request.durationDays * DAY_MS).toISOString(),
    repaid: 0,
    status: "active"
  };

  loans.set(loan.id, loan);
  setCreditLine(loan.principal, loan.id);

  return loan;
}

export function checkCreditStatus(loanId = wallet.activeLoanId): CreditStatus {
  if (!loanId) {
    return {
      health: "none",
      remainingBalance: 0,
      interestDue: 0,
      totalDue: 0,
      ltvBps: 0,
      liquidationThresholdBps: LIQUIDATION_THRESHOLD_BPS,
      daysToMaturity: 0
    };
  }

  const loan = loans.get(loanId);

  if (!loan) {
    throw new Error(`No loan found for ${loanId}.`);
  }

  const interestDue = calculateInterest(loan.principal, loan.aprBps, loan.durationDays);
  const totalDue = getLoanTotalDue(loan);
  const remainingBalance = roundMoney(Math.max(totalDue - loan.repaid, 0));
  const ltvBps = calculateLtvBps(loan);
  const daysToMaturity = Math.max(
    Math.ceil((new Date(loan.maturity).getTime() - Date.now()) / DAY_MS),
    0
  );

  let health: CreditStatus["health"] = "healthy";

  if (loan.status === "repaid") {
    health = "repaid";
  } else if (ltvBps >= LIQUIDATION_THRESHOLD_BPS) {
    health = "liquidation-risk";
  } else if (ltvBps >= WATCH_THRESHOLD_BPS || daysToMaturity <= 3) {
    health = "watch";
  }

  return {
    loan,
    health,
    remainingBalance,
    interestDue,
    totalDue,
    ltvBps,
    liquidationThresholdBps: LIQUIDATION_THRESHOLD_BPS,
    daysToMaturity
  };
}

export function repayCredit(amount?: number, loanId = wallet.activeLoanId) {
  const status = checkCreditStatus(loanId);

  if (!status.loan) {
    throw new Error("No active credit line to repay.");
  }

  const payment = roundMoney(Math.min(amount ?? status.remainingBalance, status.remainingBalance));
  status.loan.repaid = roundMoney(status.loan.repaid + payment);
  wallet.usdcBalance = roundMoney(Math.max(wallet.usdcBalance - payment, 0));
  wallet.used = roundMoney(Math.max(wallet.used - payment, 0));

  if (status.loan.repaid >= status.totalDue) {
    status.loan.status = "repaid";
    wallet.creditLimit = 0;
    wallet.used = 0;
    wallet.activeLoanId = undefined;
    depositCollateral(status.loan.collateralAsset, status.loan.collateralAmount);
  }

  return checkCreditStatus(status.loan.id);
}

export function renewCreditLine(request: RenewCreditLineRequest) {
  const previous = wallet.activeLoanId ? repayCredit() : undefined;
  const offers = requestCredit(request);

  if (offers.length === 0) {
    throw new Error("No compatible lend offers found for renewal request.");
  }

  const nextLoan = manualMatchCredit(offers[0].id, request);

  return {
    previous,
    offers,
    nextLoan,
    status: checkCreditStatus(nextLoan.id)
  };
}

export function getIntentBook() {
  return lendOffers.map(toQuote);
}

export function getLoans() {
  return Array.from(loans.values());
}
