import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type EmployeeBankDetails = {
  accountHolder: string;
  bankName: string;
  accountNumber: string;
  routingCode: string;
  upiId: string;
};

function encryptionKey() {
  const encoded = process.env.EMPLOYEE_BANK_DETAILS_ENCRYPTION_KEY?.trim();
  if (!encoded) throw new Error("Bank details encryption is not configured.");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32 || key.toString("base64") !== encoded) {
    throw new Error("Bank details encryption key must be a canonical base64 encoding of 32 random bytes.");
  }
  return key;
}

function additionalData(organizationId: string, memberId: string) {
  return Buffer.from(`employee-bank-details:v1:${organizationId}:${memberId}`, "utf8");
}

export function encryptEmployeeBankDetails(details: EmployeeBankDetails, organizationId: string, memberId: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(additionalData(organizationId, memberId));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(details), "utf8"), cipher.final()]);
  const encryptedPayload = ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
  return { encryptedPayload, accountLastFour: details.accountNumber.slice(-4).toUpperCase() };
}

export function decryptEmployeeBankDetails(encryptedPayload: string, organizationId: string, memberId: string): EmployeeBankDetails {
  const [version, encodedIv, encodedTag, encodedCiphertext, extra] = encryptedPayload.split(".");
  if (version !== "v1" || !encodedIv || !encodedTag || !encodedCiphertext || extra !== undefined) {
    throw new Error("This bank details record uses an unsupported encryption format.");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(encodedIv, "base64url"));
  decipher.setAAD(additionalData(organizationId, memberId));
  decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
  return JSON.parse(plaintext) as EmployeeBankDetails;
}

export function isBankDetailsEncryptionConfigured() {
  try { encryptionKey(); return true; }
  catch { return false; }
}
