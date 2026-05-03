import type { CollateralAsset, WalletStatus } from "./types.js";

export interface Wallet {
  walletAddress: string;
  chain: string;
  usdcBalance: number;
  creditLimit: number;
  used: number;
  collateral: Record<CollateralAsset, number>;
  activeLoanId?: string;
}

export const wallet: Wallet = {
  walletAddress: "0xAgent00000000000000000000000000000000F10e",
  chain: "base-mainnet-sim",
  usdcBalance: 0,
  creditLimit: 0,
  used: 0,
  collateral: {
    WETH: 2,
    cbBTC: 0.05
  }
};

export function getRemainingCredit() {
  return Math.max(wallet.creditLimit - wallet.used, 0);
}

export function setCreditLine(limit: number, loanId?: string) {
  wallet.creditLimit = Math.max(limit, 0);
  wallet.used = 0;
  wallet.usdcBalance += limit;
  wallet.activeLoanId = loanId;
}

export function borrow(amount: number) {
  if (amount <= 0) {
    throw new Error("Borrow amount must be greater than zero.");
  }

  if (wallet.used + amount > wallet.creditLimit) {
    throw new Error(
      `Credit limit exceeded. Requested ${amount}, remaining ${getRemainingCredit()}.`
    );
  }

  wallet.used += amount;
  wallet.usdcBalance = Math.max(wallet.usdcBalance - amount, 0);
  return wallet.used;
}

export function repay(amount: number) {
  if (amount <= 0) {
    throw new Error("Repay amount must be greater than zero.");
  }

  wallet.used = Math.max(wallet.used - amount, 0);
  wallet.usdcBalance = Math.max(wallet.usdcBalance - amount, 0);
  return wallet.used;
}

export function depositCollateral(asset: CollateralAsset, amount: number) {
  if (amount <= 0) {
    throw new Error("Collateral amount must be greater than zero.");
  }

  wallet.collateral[asset] += amount;
  return wallet.collateral[asset];
}

export function reserveCollateral(asset: CollateralAsset, amount: number) {
  if (amount <= 0) {
    throw new Error("Collateral amount must be greater than zero.");
  }

  if (wallet.collateral[asset] < amount) {
    throw new Error(
      `Insufficient ${asset} collateral. Requested ${amount}, available ${wallet.collateral[asset]}.`
    );
  }

  wallet.collateral[asset] -= amount;
  return wallet.collateral[asset];
}

export function getWalletStatus(): WalletStatus {
  return {
    walletAddress: wallet.walletAddress,
    chain: wallet.chain,
    usdcBalance: Number(wallet.usdcBalance.toFixed(2)),
    creditLimit: wallet.creditLimit,
    used: wallet.used,
    remainingCredit: getRemainingCredit(),
    collateral: wallet.collateral,
    activeLoanId: wallet.activeLoanId
  };
}
