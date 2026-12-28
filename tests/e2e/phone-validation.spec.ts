import { expect, test } from "@playwright/test";

import {
  MAX_PHONE_DIGITS,
  MIN_PHONE_DIGITS,
  sanitizePhoneInput,
  validatePhone,
} from "../../src/lib/validation";

test("validatePhone enforces numbers only and at least 11 digits", () => {
  expect(MIN_PHONE_DIGITS).toBe(11);
  expect(MAX_PHONE_DIGITS).toBe(15);

  // Required vs optional empty handling
  expect(validatePhone("", true)).toMatch(/required/i);
  expect(validatePhone("   ", true)).toMatch(/required/i);
  expect(validatePhone("", false)).toBeNull();

  // Rejects non-numeric characters (spaces, +, -, parentheses, letters)
  expect(validatePhone("+63 917 123 4567", true)).toMatch(/numbers only/i);
  expect(validatePhone("0917-123-4567", true)).toMatch(/numbers only/i);
  expect(validatePhone("0917 123 4567", true)).toMatch(/numbers only/i);
  expect(validatePhone("0917abc4567", true)).toMatch(/numbers only/i);

  // Rejects fewer than 11 digits
  expect(validatePhone("1234567", true)).toMatch(/at least 11 digits/i);
  expect(validatePhone("0917123456", true)).toMatch(/at least 11 digits/i);

  // Accepts 11 to 15 digits
  expect(validatePhone("09171234567", true)).toBeNull();
  expect(validatePhone("639171234567", true)).toBeNull();
  expect(validatePhone("123456789012345", true)).toBeNull();
  expect(validatePhone("09171234567", false)).toBeNull();

  // Rejects more than 15 digits
  expect(validatePhone("1234567890123456", true)).toMatch(/cannot exceed 15 digits/i);
});

test("sanitizePhoneInput strips non-digits and enforces max length", () => {
  expect(sanitizePhoneInput("+63 917-123-4567")).toBe("639171234567");
  expect(sanitizePhoneInput("abc0917def1234567xyz")).toBe("09171234567");
  expect(sanitizePhoneInput("12345678901234567890")).toBe("123456789012345");
});
