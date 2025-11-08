import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV, bufferCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_COOP_ID = 101;
const ERR_INVALID_DATA_HASH = 102;
const ERR_INVALID_SCORE = 103;
const ERR_INVALID_TIMESTAMP = 104;
const ERR_DATA_ALREADY_SUBMITTED = 105;
const ERR_COOP_NOT_FOUND = 106;
const ERR_ORACLE_NOT_SET = 107;
const ERR_INVALID_CARBON_FOOTPRINT = 108;
const ERR_INVALID_BIODIVERSITY = 109;
const ERR_INVALID_HARVEST_LIMIT = 110;
const ERR_INVALID_REFORESTATION = 111;
const ERR_SCORE_NOT_CALCULATED = 112;
const ERR_INVALID_UPDATE_TIMESTAMP = 113;
const ERR_INVALID_VERIFIER = 114;

interface Submission {
  coopId: number;
  dataHash: Buffer;
  carbonFootprint: number;
  biodiversityScore: number;
  harvestLimit: number;
  reforestationEffort: number;
  performanceScore: number;
  timestamp: number;
  submitter: string;
  verified: boolean;
}

interface VerificationLog {
  submissionId: number;
  verifier: string;
  score: number;
  timestamp: number;
  status: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class PerformanceVerifierMock {
  state: {
    oracleContract: string | null;
    lastSubmissionId: number;
    submissions: Map<number, Submission>;
    submissionByCoop: Map<string, number>;
    verificationLogs: Map<number, VerificationLog>;
  } = {
    oracleContract: null,
    lastSubmissionId: 0,
    submissions: new Map(),
    submissionByCoop: new Map(),
    verificationLogs: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  oracle: string = "ST2ORACLE";

  reset() {
    this.state = {
      oracleContract: null,
      lastSubmissionId: 0,
      submissions: new Map(),
      submissionByCoop: new Map(),
      verificationLogs: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
  }

  setOracleContract(contractPrincipal: string): Result<boolean> {
    if (this.state.oracleContract !== null) return { ok: false, value: false };
    this.state.oracleContract = contractPrincipal;
    return { ok: true, value: true };
  }

  submitData(
    coopId: number,
    dataHash: Buffer,
    carbonFootprint: number,
    biodiversityScore: number,
    harvestLimit: number,
    reforestationEffort: number
  ): Result<number> {
    if (coopId <= 0) return { ok: false, value: ERR_INVALID_COOP_ID };
    if (dataHash.length === 0) return { ok: false, value: ERR_INVALID_DATA_HASH };
    if (carbonFootprint > 1000) return { ok: false, value: ERR_INVALID_CARBON_FOOTPRINT };
    if (biodiversityScore > 100) return { ok: false, value: ERR_INVALID_BIODIVERSITY };
    if (harvestLimit > 5000) return { ok: false, value: ERR_INVALID_HARVEST_LIMIT };
    if (reforestationEffort < 10) return { ok: false, value: ERR_INVALID_REFORESTATION };
    const key = `${coopId}-${dataHash.toString("hex")}`;
    if (this.state.submissionByCoop.has(key)) return { ok: false, value: ERR_DATA_ALREADY_SUBMITTED };
    const id = this.state.lastSubmissionId;
    const submission: Submission = {
      coopId,
      dataHash,
      carbonFootprint,
      biodiversityScore,
      harvestLimit,
      reforestationEffort,
      performanceScore: 0,
      timestamp: this.blockHeight,
      submitter: this.caller,
      verified: false,
    };
    this.state.submissions.set(id, submission);
    this.state.submissionByCoop.set(key, id);
    this.state.lastSubmissionId++;
    return { ok: true, value: id };
  }

  evaluatePerformance(submissionId: number): Result<number> {
    const submission = this.state.submissions.get(submissionId);
    if (!submission) return { ok: false, value: ERR_COOP_NOT_FOUND };
    if (this.caller !== this.state.oracleContract) return { ok: false, value: ERR_INVALID_VERIFIER };
    if (submission.verified) return { ok: false, value: ERR_INVALID_UPDATE_TIMESTAMP };
    const score = Math.floor(
      ((1000 - submission.carbonFootprint) * 25) / 1000 +
      (submission.biodiversityScore * 25) / 100 +
      ((5000 - submission.harvestLimit) * 25) / 5000 +
      (submission.reforestationEffort * 25) / 10
    );
    if (score > 100) return { ok: false, value: ERR_INVALID_SCORE };
    this.state.submissions.set(submissionId, { ...submission, performanceScore: score, verified: true });
    this.state.verificationLogs.set(submissionId, {
      submissionId,
      verifier: this.caller,
      score,
      timestamp: this.blockHeight,
      status: "verified",
    });
    return { ok: true, value: score };
  }

  flagNonCompliance(submissionId: number): Result<boolean> {
    const submission = this.state.submissions.get(submissionId);
    if (!submission) return { ok: false, value: false };
    if (this.caller !== this.state.oracleContract) return { ok: false, value: ERR_INVALID_VERIFIER };
    if (submission.verified) return { ok: false, value: ERR_INVALID_UPDATE_TIMESTAMP };
    this.state.submissions.set(submissionId, { ...submission, verified: false });
    this.state.verificationLogs.set(submissionId, {
      submissionId,
      verifier: this.caller,
      score: 0,
      timestamp: this.blockHeight,
      status: "flagged",
    });
    return { ok: true, value: true };
  }

  getSubmission(submissionId: number): Submission | null {
    return this.state.submissions.get(submissionId) || null;
  }

  getScore(submissionId: number): Result<number> {
    const submission = this.state.submissions.get(submissionId);
    if (!submission) return { ok: false, value: ERR_SCORE_NOT_CALCULATED };
    return { ok: true, value: submission.performanceScore };
  }
}

describe("PerformanceVerifier", () => {
  let contract: PerformanceVerifierMock;
  const dataHash = Buffer.from("a".repeat(32));

  beforeEach(() => {
    contract = new PerformanceVerifierMock();
    contract.reset();
  });

  it("submits data successfully", () => {
    contract.setOracleContract("ST2ORACLE");
    const result = contract.submitData(1, dataHash, 500, 80, 2000, 20);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const submission = contract.getSubmission(0);
    expect(submission?.coopId).toBe(1);
    expect(submission?.carbonFootprint).toBe(500);
    expect(submission?.biodiversityScore).toBe(80);
    expect(submission?.harvestLimit).toBe(2000);
    expect(submission?.reforestationEffort).toBe(20);
    expect(submission?.submitter).toBe("ST1TEST");
    expect(submission?.verified).toBe(false);
  });

  it("rejects duplicate submission", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.submitData(1, dataHash, 500, 80, 2000, 20);
    const result = contract.submitData(1, dataHash, 600, 90, 3000, 30);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_DATA_ALREADY_SUBMITTED);
  });

  it("rejects invalid coop id", () => {
    contract.setOracleContract("ST2ORACLE");
    const result = contract.submitData(0, dataHash, 500, 80, 2000, 20);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_COOP_ID);
  });

  it("rejects invalid data hash", () => {
    contract.setOracleContract("ST2ORACLE");
    const result = contract.submitData(1, Buffer.from(""), 500, 80, 2000, 20);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DATA_HASH);
  });

  it("rejects invalid carbon footprint", () => {
    contract.setOracleContract("ST2ORACLE");
    const result = contract.submitData(1, dataHash, 1001, 80, 2000, 20);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CARBON_FOOTPRINT);
  });

  it("evaluates performance successfully", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.caller = "ST2ORACLE";
    contract.submitData(1, dataHash, 500, 80, 2000, 20);
    const result = contract.evaluatePerformance(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBeGreaterThan(0);
    expect(result.value).toBeLessThanOrEqual(100);
    const submission = contract.getSubmission(0);
    expect(submission?.verified).toBe(true);
    expect(submission?.performanceScore).toBe(result.value);
    const log = contract.state.verificationLogs.get(0);
    expect(log?.status).toBe("verified");
    expect(log?.verifier).toBe("ST2ORACLE");
  });

  it("rejects evaluation by non-oracle", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.submitData(1, dataHash, 500, 80, 2000, 20);
    const result = contract.evaluatePerformance(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_VERIFIER);
  });

  it("flags non-compliance successfully", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.caller = "ST2ORACLE";
    contract.submitData(1, dataHash, 500, 80, 2000, 20);
    const result = contract.flagNonCompliance(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const submission = contract.getSubmission(0);
    expect(submission?.verified).toBe(false);
    const log = contract.state.verificationLogs.get(0);
    expect(log?.status).toBe("flagged");
  });

  it("rejects non-compliance flag by non-oracle", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.submitData(1, dataHash, 500, 80, 2000, 20);
    const result = contract.flagNonCompliance(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_VERIFIER);
  });

  it("gets score successfully", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.caller = "ST2ORACLE";
    contract.submitData(1, dataHash, 500, 80, 2000, 20);
    contract.evaluatePerformance(0);
    const result = contract.getScore(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBeGreaterThan(0);
  });

  it("rejects score retrieval for non-existent submission", () => {
    contract.setOracleContract("ST2ORACLE");
    const result = contract.getScore(99);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_SCORE_NOT_CALCULATED);
  });

  it("sets oracle contract successfully", () => {
    const result = contract.setOracleContract("ST2ORACLE");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.oracleContract).toBe("ST2ORACLE");
  });
});