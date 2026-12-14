import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import ts from "typescript";

process.env.EMPLOYEE_BANK_DETAILS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const source = (await readFile(new URL("../lib/security/employee-bank-details.ts", import.meta.url), "utf8"))
  .replace(/^import "server-only";\r?\n/, "");
const javascript = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const cryptoModule = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);

const details = {
  accountHolder: "Test Employee",
  bankName: "Example Bank",
  accountNumber: "1234567890",
  routingCode: "ABCD0123456",
  upiId: "test@example",
};
const encrypted = cryptoModule.encryptEmployeeBankDetails(details, "tenant-one", "member-one");
const decrypted = cryptoModule.decryptEmployeeBankDetails(encrypted.encryptedPayload, "tenant-one", "member-one");
if (JSON.stringify(decrypted) !== JSON.stringify(details) || encrypted.accountLastFour !== "7890") {
  throw new Error("Bank detail encryption round-trip or account masking failed.");
}

let wrongTenantRejected = false;
try { cryptoModule.decryptEmployeeBankDetails(encrypted.encryptedPayload, "tenant-two", "member-one"); }
catch { wrongTenantRejected = true; }
if (!wrongTenantRejected) throw new Error("Bank ciphertext was accepted in another tenant.");

console.log("Bank encryption round-trip, account masking, and tenant binding passed.");
