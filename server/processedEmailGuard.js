const ProcessedEmail = require("./models/ProcessedEmail");

async function claimEmail(messageId, sender = "", subject = "") {
  try {
    const record = await ProcessedEmail.create({
      messageId,
      sender,
      subject,
      status: "processing",
    });

    return {
      claimed: true,
      record,
    };
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }
  }

  const existing = await ProcessedEmail.findOne({ messageId });

  if (!existing) {
    throw new Error("Email record disappeared during claim");
  }

  if (existing.status !== "failed") {
    return {
      claimed: false,
      status: existing.status,
    };
  }

  const retried = await ProcessedEmail.findOneAndUpdate(
    {
      messageId,
      status: "failed",
    },
    {
      $set: {
        sender,
        subject,
        status: "processing",
        processedAt: null,
      },
    },
    { returnDocument: "after" }
  );

  if (!retried) {
    return {
      claimed: false,
      status: "processing",
    };
  }

  return {
    claimed: true,
    record: retried,
  };
}

module.exports = { claimEmail };