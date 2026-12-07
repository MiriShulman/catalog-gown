const {
  validateAttachments,
  buildAutomaticInstructionsEmail,
} = require("./gmailService");

const tests = [
  {
    name: "One image + one PDF",
    files: [
      { filename: "dress.jpg", mimeType: "image/jpeg" },
      { filename: "receipt.pdf", mimeType: "application/pdf" },
    ],
    expected: true,
  },
  {
    name: "Two images + one PDF",
    files: [
      { filename: "dress1.jpg", mimeType: "image/jpeg" },
      { filename: "dress2.jpg", mimeType: "image/jpeg" },
      { filename: "receipt.pdf", mimeType: "application/pdf" },
    ],
    expected: false,
  },
  {
    name: "Image without PDF",
    files: [
      { filename: "dress.jpg", mimeType: "image/jpeg" },
    ],
    expected: false,
  },
  {
    name: "Image + two PDFs",
    files: [
      { filename: "dress.jpg", mimeType: "image/jpeg" },
      { filename: "receipt1.pdf", mimeType: "application/pdf" },
      { filename: "receipt2.pdf", mimeType: "application/pdf" },
    ],
    expected: false,
  },
  {
    name: "Unsupported file",
    files: [
      { filename: "dress.txt", mimeType: "text/plain" },
      { filename: "receipt.pdf", mimeType: "application/pdf" },
    ],
    expected: false,
  },
];

let failed = 0;

for (const test of tests) {
  const result = validateAttachments(test.files, 1);
  const passed = result.valid === test.expected;

  console.log(
    `${passed ? "PASS" : "FAIL"}: ${test.name}`,
    "| valid =", result.valid,
    "| errors =", result.errors.length
  );

  if (!passed) failed++;
}

const email = buildAutomaticInstructionsEmail(
  ["Missing price"],
  ["Exactly one image is required"]
);

console.log(
  email.subject && email.text
    ? "PASS: Correction email built"
    : "FAIL: Correction email built"
);

if (!email.subject || !email.text) failed++;

console.log(`\nRESULT: ${failed === 0 ? "ALL TESTS PASSED" : `${failed} TESTS FAILED`}`);

process.exitCode = failed === 0 ? 0 : 1;
