const mongoose = require("mongoose");

const processedEmailSchema = new mongoose.Schema(
  {
    messageId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },

    sender: {
      type: String,
      default: "",
    },

    subject: {
      type: String,
      default: "",
    },

    status: {
      type: String,
      enum: ["processing", "completed", "failed", "needs_info", "correction_email_sent"],
      default: "processing",
    },

    processedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("ProcessedEmail", processedEmailSchema);