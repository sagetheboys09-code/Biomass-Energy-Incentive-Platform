import { describe, it, expect, beforeEach } from "vitest";
import { uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 200;
const ERR_INVALID_COOP_ID = 201;
const ERR_INVALID_SUBMISSION_ID = 202;
const ERR_INVALID_AMOUNT = 203;
const ERR_INSUFFICIENT_BALANCE = 204;
const ERR_SUBMISSION_NOT_VERIFIED = 205;
const ERR_ALREADY_DISTRIBUTED = 206;
const ERR_INVALID_TIMESTAMP = 207;
const ERR_ORACLE_NOT_SET = 208;
const ERR_INVALID_REWARD_RATE = 209;
const ERR_COOP_NOT_FOUND = 210;
const ERR_INVALID_VERIFIER = 211;

interface Reward {
  coopId: number;
  submissionId: number;
  amount: number;
  timestamp: number;
  recipient: string;
  distributed: boolean;
}

interface DistributionLog {
  rewardId: number;
  coopId: number;
  amount: number;
  timestamp: number;
  verifier: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class RewardDistributorMock {
  state: {
    oracleContract: string | null;
    rewardRate: number;
    totalDistributed: number;
    rewards: Map<number, Reward>;
    coopBalances: Map<number, number>;
    distributionLogs: Map<number, DistributionLog>;
  } = {
    oracleContract: null,
    rewardRate: 50,
    totalDistributed: 0,
    rewards: new Map(),
    coopBalances: new Map(),
    distributionLogs: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  oracle: string = "ST2ORACLE";
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];

  reset() {
    this.state = {
      oracleContract: null,
      rewardRate: 50,
      totalDistributed: 0,
      rewards: new Map(),
      coopBalances: new Map(),
      distributionLogs: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
  }

  setOracleContract(contractPrincipal: string): Result<boolean> {
    if (this.state.oracleContract !== null) return { ok: false, value: false };
    this.state.oracleContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setRewardRate(newRate: number): Result<boolean> {
    if (newRate > 100) return { ok: false, value: ERR_INVALID_REWARD_RATE };
    if (this.caller !== this.state.oracleContract)
      return { ok: false, value: ERR_INVALID_VERIFIER };
    this.state.rewardRate = newRate;
    return { ok: true, value: true };
  }

  distributeReward(
    coopId: number,
    submissionId: number,
    amount: number,
    recipient: string
  ): Result<number> {
    if (coopId <= 0) return { ok: false, value: ERR_INVALID_COOP_ID };
    if (submissionId <= 0)
      return { ok: false, value: ERR_INVALID_SUBMISSION_ID };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (this.caller !== this.state.oracleContract)
      return { ok: false, value: ERR_INVALID_VERIFIER };
    const currentBalance = this.state.coopBalances.get(coopId) || 0;
    if (amount > currentBalance)
      return { ok: false, value: ERR_INSUFFICIENT_BALANCE };
    const rewardId = this.state.totalDistributed;
    if (this.state.rewards.has(rewardId))
      return { ok: false, value: ERR_ALREADY_DISTRIBUTED };
    const reward: Reward = {
      coopId,
      submissionId,
      amount,
      timestamp: this.blockHeight,
      recipient,
      distributed: true,
    };
    this.state.rewards.set(rewardId, reward);
    this.state.distributionLogs.set(rewardId, {
      rewardId,
      coopId,
      amount,
      timestamp: this.blockHeight,
      verifier: this.caller,
    });
    this.state.coopBalances.set(coopId, currentBalance - amount);
    this.state.totalDistributed++;
    this.stxTransfers.push({ amount, from: this.caller, to: recipient });
    return { ok: true, value: rewardId };
  }

  fundCoop(coopId: number, amount: number): Result<boolean> {
    if (coopId <= 0) return { ok: false, value: ERR_INVALID_COOP_ID };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    const currentBalance = this.state.coopBalances.get(coopId) || 0;
    this.state.coopBalances.set(coopId, currentBalance + amount);
    this.stxTransfers.push({ amount, from: this.caller, to: "contract" });
    return { ok: true, value: true };
  }

  calculateRewardAmount(submissionId: number, score: number): Result<number> {
    if (submissionId <= 0)
      return { ok: false, value: ERR_INVALID_SUBMISSION_ID };
    if (score > 100) return { ok: false, value: ERR_INVALID_AMOUNT };
    const amount = score * this.state.rewardRate * 1000000;
    return { ok: true, value: amount };
  }

  getReward(rewardId: number): Reward | null {
    return this.state.rewards.get(rewardId) || null;
  }

  getCoopBalance(coopId: number): Result<number> {
    return { ok: true, value: this.state.coopBalances.get(coopId) || 0 };
  }

  getDistributionLog(rewardId: number): DistributionLog | null {
    return this.state.distributionLogs.get(rewardId) || null;
  }

  getRewardRate(): Result<number> {
    return { ok: true, value: this.state.rewardRate };
  }

  getTotalDistributed(): Result<number> {
    return { ok: true, value: this.state.totalDistributed };
  }
}

describe("RewardDistributor", () => {
  let contract: RewardDistributorMock;

  beforeEach(() => {
    contract = new RewardDistributorMock();
    contract.reset();
  });

  it("funds coop successfully", () => {
    const result = contract.fundCoop(1, 1000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const balance = contract.getCoopBalance(1);
    expect(balance.ok).toBe(true);
    expect(balance.value).toBe(1000);
    expect(contract.stxTransfers).toEqual([
      { amount: 1000, from: "ST1TEST", to: "contract" },
    ]);
  });

  it("rejects invalid coop id for funding", () => {
    const result = contract.fundCoop(0, 1000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_COOP_ID);
  });

  it("rejects invalid amount for funding", () => {
    const result = contract.fundCoop(1, 0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AMOUNT);
  });

  it("distributes reward successfully", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.caller = "ST2ORACLE";
    contract.fundCoop(1, 2000);
    const result = contract.distributeReward(1, 1, 1000, "ST3RECIPIENT");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const reward = contract.getReward(0);
    expect(reward?.coopId).toBe(1);
    expect(reward?.submissionId).toBe(1);
    expect(reward?.amount).toBe(1000);
    expect(reward?.recipient).toBe("ST3RECIPIENT");
    expect(reward?.distributed).toBe(true);
    const log = contract.getDistributionLog(0);
    expect(log?.verifier).toBe("ST2ORACLE");
    const balance = contract.getCoopBalance(1);
    expect(balance.value).toBe(1000);
  });

  it("rejects distribution by non-oracle", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.fundCoop(1, 2000);
    const result = contract.distributeReward(1, 1, 1000, "ST3RECIPIENT");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_VERIFIER);
  });

  it("rejects distribution with insufficient balance", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.caller = "ST2ORACLE";
    contract.fundCoop(1, 500);
    const result = contract.distributeReward(1, 1, 1000, "ST3RECIPIENT");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INSUFFICIENT_BALANCE);
  });

  it("sets reward rate successfully", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.caller = "ST2ORACLE";
    const result = contract.setRewardRate(75);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const rate = contract.getRewardRate();
    expect(rate.ok).toBe(true);
    expect(rate.value).toBe(75);
  });

  it("rejects invalid reward rate", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.caller = "ST2ORACLE";
    const result = contract.setRewardRate(101);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_REWARD_RATE);
  });

  it("calculates reward amount correctly", () => {
    contract.setOracleContract("ST2ORACLE");
    const result = contract.calculateRewardAmount(1, 80);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(80 * 50 * 1000000);
  });

  it("rejects invalid score for reward calculation", () => {
    contract.setOracleContract("ST2ORACLE");
    const result = contract.calculateRewardAmount(1, 101);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AMOUNT);
  });

  it("gets total distributed correctly", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.caller = "ST2ORACLE";
    contract.fundCoop(1, 2000);
    contract.distributeReward(1, 1, 1000, "ST3RECIPIENT");
    const result = contract.getTotalDistributed();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
  });

  it("sets oracle contract successfully", () => {
    const result = contract.setOracleContract("ST2ORACLE");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.oracleContract).toBe("ST2ORACLE");
  });
});
