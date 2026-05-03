export type StepLog = string;

export type AgentCircuit = "single" | "credit-check" | "loop" | "credit-line";
export type CollateralAsset = "WETH" | "cbBTC";
export type LoanStatus = "active" | "repaid" | "expired";

export interface AgentTaskRequest {
  task: string;
}

export interface AgentTaskResponse {
  result: string;
  creditUsed: number;
  remainingCredit: number;
  steps: StepLog[];
}

export interface WalletStatus {
  walletAddress: string;
  chain: string;
  usdcBalance: number;
  creditLimit: number;
  used: number;
  remainingCredit: number;
  collateral: Record<CollateralAsset, number>;
  activeLoanId?: string;
}

export interface CreditRequest {
  principal: number;
  collateralAsset: CollateralAsset;
  collateralAmount: number;
  maxAprBps: number;
  durationDays: number;
}

export interface LendOffer {
  id: string;
  lender: string;
  principal: number;
  aprBps: number;
  durationDays: number;
  collateralAsset: CollateralAsset;
  minCollateralAmount: number;
}

export interface CreditQuote extends LendOffer {
  estimatedInterest: number;
  totalDue: number;
}

export interface Loan {
  id: string;
  offerId: string;
  borrower: string;
  principal: number;
  aprBps: number;
  durationDays: number;
  collateralAsset: CollateralAsset;
  collateralAmount: number;
  borrowedAt: string;
  maturity: string;
  repaid: number;
  status: LoanStatus;
}

export interface CreditStatus {
  loan?: Loan;
  health: "none" | "healthy" | "watch" | "liquidation-risk" | "repaid";
  remainingBalance: number;
  interestDue: number;
  totalDue: number;
  ltvBps: number;
  liquidationThresholdBps: number;
  daysToMaturity: number;
}

export interface RenewCreditLineRequest extends CreditRequest {
  repayAmount?: number;
}
