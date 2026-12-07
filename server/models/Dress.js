const mongoose = require("mongoose");

const dressSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },

    color: {
      type: String,
      required: true,
    },

    size: {
      type: String,
      required: true,
    },

    price: {
      type: Number,
      required: true,
      min: 0,
      max: 400,
    },

    ownerName: {
      type: String,
      required: true,
    },

    phone: {
      type: String,
      required: true,
    },

    email: {
      type: String,
      default: "",
    },

    city: {
      type: String,
      required: true,
    },

    description: {
      type: String,
      default: "",
    },

    additionalDetails: {
      type: String,
      default: "",
    },

    imageUrl: {
      type: String,
      default: "",
    },

    // סטטוס פרסום השמלה
    status: {
      type: String,
      enum: ["pending", "approved"],
      default: "pending",
    },
        paymentProofUrl: {
      type: String,
      required: true,
    },

    // מקור השמלה - עבור שמלות שמגיעות דרך Gmail
    sourceEmailId: {
      type: String,
      default: undefined,
    },

    sourceDressIndex: {
      type: Number,
      default: undefined,
    },
  },
  {
    timestamps: true,
  }
);

// מניעת שמירת אותה שמלה פעמיים מאותו מייל
dressSchema.index(
  {
    sourceEmailId: 1,
    sourceDressIndex: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      sourceEmailId: { $type: "string" },
      sourceDressIndex: { $type: "number" },
    },
    name: "unique_email_dress",
  }
);

module.exports = mongoose.model("Dress", dressSchema);