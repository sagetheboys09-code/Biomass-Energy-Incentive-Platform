import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 300;
const ERR_INVALID_COOP_ID = 301;
const ERR_INVALID_NAME = 302;
const ERR_INVALID_LOCATION = 303;
const ERR_INVALID_SIZE = 304;
const ERR_COOP_ALREADY_EXISTS = 305;
const ERR_COOP_NOT_FOUND = 306;
const ERR_INVALID_TIMESTAMP = 307;
const ERR_INVALID_UPDATE_PARAM = 308;
const ERR_MAX_COOPS_EXCEEDED = 309;
const ERR_INVALID_STATUS = 310;
const ERR_INVALID_CONTACT = 311;
const ERR_INVALID_BASELINE = 312;

interface Cooperative {
  name: string;
  location: string;
  size: number;
  baselineCarbon: number;
  baselineBiodiversity: number;
  contact: string;
  timestamp: number;
  creator: string;
  status: boolean;
}

interface CoopUpdate {
  updateName: string;
  updateLocation: string;
  updateSize: number;
  updateContact: string;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class CoopRegistryMock {
  state: {
    nextCoopId: number;
    maxCoops: number;
    registrationFee: number;
    cooperatives: Map<number, Cooperative>;
    coopsByName: Map<string, number>;
    coopUpdates: Map<number, CoopUpdate>;
  } = {
    nextCoopId: 0,
    maxCoops: 1000,
    registrationFee: 500,
    cooperatives: new Map(),
    coopsByName: new Map(),
    coopUpdates: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];

  reset() {
    this.state = {
      nextCoopId: 0,
      maxCoops: 1000,
      registrationFee: 500,
      cooperatives: new Map(),
      coopsByName: new Map(),
      coopUpdates: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
  }

  setRegistrationFee(newFee: number): Result<boolean> {
    if (this.caller !== "contract")
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newFee < 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    this.state.registrationFee = newFee;
    return { ok: true, value: true };
  }

  registerCoop(
    name: string,
    location: string,
    size: number,
    baselineCarbon: number,
    baselineBiodiversity: number,
    contact: string
  ): Result<number> {
    if (this.state.nextCoopId >= this.state.maxCoops)
      return { ok: false, value: ERR_MAX_COOPS_EXCEEDED };
    if (!name || name.length > 100)
      return { ok: false, value: ERR_INVALID_NAME };
    if (!location || location.length > 100)
      return { ok: false, value: ERR_INVALID_LOCATION };
    if (size <= 0 || size > 1000) return { ok: false, value: ERR_INVALID_SIZE };
    if (baselineCarbon <= 0) return { ok: false, value: ERR_INVALID_BASELINE };
    if (baselineBiodiversity <= 0)
      return { ok: false, value: ERR_INVALID_BASELINE };
    if (!contact || contact.length > 50)
      return { ok: false, value: ERR_INVALID_CONTACT };
    if (this.state.coopsByName.has(name))
      return { ok: false, value: ERR_COOP_ALREADY_EXISTS };
    const coopId = this.state.nextCoopId;
    const coop: Cooperative = {
      name,
      location,
      size,
      baselineCarbon,
      baselineBiodiversity,
      contact,
      timestamp: this.blockHeight,
      creator: this.caller,
      status: true,
    };
    this.state.cooperatives.set(coopId, coop);
    this.state.coopsByName.set(name, coopId);
    this.state.nextCoopId++;
    this.stxTransfers.push({
      amount: this.state.registrationFee,
      from: this.caller,
      to: "contract",
    });
    return { ok: true, value: coopId };
  }

  updateCoop(
    coopId: number,
    newName: string,
    newLocation: string,
    newSize: number,
    newContact: string
  ): Result<boolean> {
    const coop = this.state.cooperatives.get(coopId);
    if (!coop) return { ok: false, value: ERR_COOP_NOT_FOUND };
    if (coop.creator !== this.caller)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!newName || newName.length > 100)
      return { ok: false, value: ERR_INVALID_NAME };
    if (!newLocation || newLocation.length > 100)
      return { ok: false, value: ERR_INVALID_LOCATION };
    if (newSize <= 0 || newSize > 1000)
      return { ok: false, value: ERR_INVALID_SIZE };
    if (!newContact || newContact.length > 50)
      return { ok: false, value: ERR_INVALID_CONTACT };
    if (newName !== coop.name && this.state.coopsByName.has(newName))
      return { ok: false, value: ERR_COOP_ALREADY_EXISTS };
    this.state.coopsByName.delete(coop.name);
    this.state.coopsByName.set(newName, coopId);
    const updatedCoop: Cooperative = {
      ...coop,
      name: newName,
      location: newLocation,
      size: newSize,
      contact: newContact,
      timestamp: this.blockHeight,
    };
    this.state.cooperatives.set(coopId, updatedCoop);
    this.state.coopUpdates.set(coopId, {
      updateName: newName,
      updateLocation: newLocation,
      updateSize: newSize,
      updateContact: newContact,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  toggleCoopStatus(coopId: number): Result<boolean> {
    const coop = this.state.cooperatives.get(coopId);
    if (!coop) return { ok: false, value: ERR_COOP_NOT_FOUND };
    if (coop.creator !== this.caller)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.cooperatives.set(coopId, { ...coop, status: !coop.status });
    return { ok: true, value: true };
  }

  getCoop(coopId: number): Cooperative | null {
    return this.state.cooperatives.get(coopId) || null;
  }

  getCoopByName(name: string): Cooperative | null {
    const coopId = this.state.coopsByName.get(name);
    return coopId !== undefined
      ? this.state.cooperatives.get(coopId) || null
      : null;
  }

  getCoopUpdate(coopId: number): CoopUpdate | null {
    return this.state.coopUpdates.get(coopId) || null;
  }

  getRegistrationFee(): Result<number> {
    return { ok: true, value: this.state.registrationFee };
  }

  getCoopCount(): Result<number> {
    return { ok: true, value: this.state.nextCoopId };
  }
}

describe("CoopRegistry", () => {
  let contract: CoopRegistryMock;

  beforeEach(() => {
    contract = new CoopRegistryMock();
    contract.reset();
  });

  it("registers coop successfully", () => {
    const result = contract.registerCoop(
      "GreenCoop",
      "Forestville",
      50,
      100,
      80,
      "contact@coop.com"
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const coop = contract.getCoop(0);
    expect(coop?.name).toBe("GreenCoop");
    expect(coop?.location).toBe("Forestville");
    expect(coop?.size).toBe(50);
    expect(coop?.baselineCarbon).toBe(100);
    expect(coop?.baselineBiodiversity).toBe(80);
    expect(coop?.contact).toBe("contact@coop.com");
    expect(coop?.status).toBe(true);
    expect(contract.stxTransfers).toEqual([
      { amount: 500, from: "ST1TEST", to: "contract" },
    ]);
  });

  it("rejects duplicate coop name", () => {
    contract.registerCoop(
      "GreenCoop",
      "Forestville",
      50,
      100,
      80,
      "contact@coop.com"
    );
    const result = contract.registerCoop(
      "GreenCoop",
      "Rivertown",
      100,
      200,
      90,
      "new@coop.com"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_COOP_ALREADY_EXISTS);
  });

  it("rejects invalid name", () => {
    const result = contract.registerCoop(
      "",
      "Forestville",
      50,
      100,
      80,
      "contact@coop.com"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_NAME);
  });

  it("rejects invalid size", () => {
    const result = contract.registerCoop(
      "GreenCoop",
      "Forestville",
      1001,
      100,
      80,
      "contact@coop.com"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_SIZE);
  });

  it("updates coop successfully", () => {
    contract.registerCoop(
      "GreenCoop",
      "Forestville",
      50,
      100,
      80,
      "contact@coop.com"
    );
    const result = contract.updateCoop(
      0,
      "NewCoop",
      "Rivertown",
      75,
      "new@coop.com"
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const coop = contract.getCoop(0);
    expect(coop?.name).toBe("NewCoop");
    expect(coop?.location).toBe("Rivertown");
    expect(coop?.size).toBe(75);
    expect(coop?.contact).toBe("new@coop.com");
    const update = contract.getCoopUpdate(0);
    expect(update?.updateName).toBe("NewCoop");
    expect(update?.updater).toBe("ST1TEST");
  });

  it("rejects update by non-creator", () => {
    contract.registerCoop(
      "GreenCoop",
      "Forestville",
      50,
      100,
      80,
      "contact@coop.com"
    );
    contract.caller = "ST2FAKE";
    const result = contract.updateCoop(
      0,
      "NewCoop",
      "Rivertown",
      75,
      "new@coop.com"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("toggles coop status successfully", () => {
    contract.registerCoop(
      "GreenCoop",
      "Forestville",
      50,
      100,
      80,
      "contact@coop.com"
    );
    const result = contract.toggleCoopStatus(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const coop = contract.getCoop(0);
    expect(coop?.status).toBe(false);
  });

  it("rejects status toggle for non-existent coop", () => {
    const result = contract.toggleCoopStatus(99);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_COOP_NOT_FOUND);
  });

  it("sets registration fee successfully", () => {
    contract.caller = "contract";
    const result = contract.setRegistrationFee(1000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const fee = contract.getRegistrationFee();
    expect(fee.ok).toBe(true);
    expect(fee.value).toBe(1000);
  });

  it("gets coop count correctly", () => {
    contract.registerCoop(
      "GreenCoop",
      "Forestville",
      50,
      100,
      80,
      "contact@coop.com"
    );
    contract.registerCoop("BlueCoop", "Rivertown", 75, 200, 90, "new@coop.com");
    const result = contract.getCoopCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("rejects registration with max coops exceeded", () => {
    contract.state.maxCoops = 1;
    contract.registerCoop(
      "GreenCoop",
      "Forestville",
      50,
      100,
      80,
      "contact@coop.com"
    );
    const result = contract.registerCoop(
      "BlueCoop",
      "Rivertown",
      75,
      200,
      90,
      "new@coop.com"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_COOPS_EXCEEDED);
  });
});
