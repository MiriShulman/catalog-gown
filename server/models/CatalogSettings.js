
const mongoose = require("mongoose");

const catalogSettingsSchema = new mongoose.Schema(
  {
    mode: {
      type: String,
      enum: ["uploaded_pdf", "automatic"],
      default: "uploaded_pdf",
    },

    pdfPath: {
      type: String,
      default: "",
    },

    originalFilename: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model(
  "CatalogSettings",
  catalogSettingsSchema
);
