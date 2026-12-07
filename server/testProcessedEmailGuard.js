require("dotenv").config();

const mongoose = require("mongoose");
const ProcessedEmail = require("./models/ProcessedEmail");
const { claimEmail } = require("./processedEmailGuard");

async function test() {
  let connected = false;
  const failedTestId = "TEST-FAILED-" + Date.now();
  const concurrentTestId = "TEST-CONCURRENT-" + Date.now();
  const concurrentRetryId = "TEST-CONCURRENT-RETRY-" + Date.now();
  const correctionTestId = "TEST-CORRECTION-" + Date.now();

  try {
    await mongoose.connect(process.env.MONGODB_URI);
    connected = true;
    console.log("Connected to MongoDB");

    // Test 1: Retry after failure
    await ProcessedEmail.create({
      messageId: failedTestId,
      status: "failed",
    });

    const retry = await claimEmail(failedTestId);
    

    console.log("Retry claimed:", retry.claimed);
    console.log("Retry status:", retry.record?.status);

    if (!retry.claimed || retry.record.status !== "processing") {
      throw  Error("Failed retry test");
    }

    // Test 2: Concurrent claims
    const results = await Promise.all([
      claimEmail(concurrentTestId),
      claimEmail(concurrentTestId),
      claimEmail(concurrentTestId),
    ]);

    const successfulClaims = results.filter(
      (result) => result.claimed
    ).length;

    console.log("Concurrent successful claims:", successfulClaims);

    if (successfulClaims !== 1) {
      throw new Error("Concurrent claim test failed");
    }

    // Test 3: Concurrent retries after failure
    await ProcessedEmail.create({
      messageId: concurrentRetryId,
      status: "failed",
    });

    const retryResults = await Promise.all([
      claimEmail(concurrentRetryId),
      claimEmail(concurrentRetryId),
      claimEmail(concurrentRetryId),
    ]);

    const successfulRetries = retryResults.filter(
      (result) => result.claimed
    ).length;

    console.log("Concurrent successful retries:", successfulRetries);

    if (successfulRetries !== 1) {
      throw new Error("Concurrent retry test failed");
    }

    // Test 4: Correction email status cannot be overwritten
    await ProcessedEmail.create({
      messageId: correctionTestId,
      status: "processing",
    });

    const correctionUpdate = await ProcessedEmail.updateOne(
      { messageId: correctionTestId, status: "processing" },
      {
        $set: {
          status: "correction_email_sent",
          processedAt: new Date(),
        },
      }
    );

    if (correctionUpdate.modifiedCount !== 1) {
      throw new Error("Failed to save correction_email_sent");
    }

    const failedUpdate = await ProcessedEmail.updateOne(
      { messageId: correctionTestId, status: "processing" },
      {
        $set: {
          status: "failed",
          processedAt: null,
        },
      }
    );

    if (failedUpdate.modifiedCount !== 0) {
      throw new Error("Correction status was incorrectly overwritten");
    }

    const correctionRetry = await claimEmail(correctionTestId);

    if (correctionRetry.claimed) {
      throw new Error("Correction email was processed again");
    }

    if (correctionRetry.status !== "correction_email_sent") {
      throw new Error("Unexpected correction status");
    }

    console.log("PASS: Correction status cannot be overwritten");
    console.log("PASS: Correction email cannot be processed again");

    console.log("SUCCESS: All tests passed");
  }   finally {
    if (connected) {
      await ProcessedEmail.deleteMany({
        messageId: {
          $in: [
            failedTestId,
            concurrentTestId,
            concurrentRetryId,
            correctionTestId,
          ],
        },
      });

      console.log("Test records deleted");

      await mongoose.disconnect();
    }
  }
}

test().catch((error) => {
  console.error("TEST FAILED:", error);
  process.exitCode = 1;
});