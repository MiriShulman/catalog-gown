const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
require("dotenv").config();
const crypto = require("crypto");

const Dress = require("./models/Dress");
const CatalogSettings = require("./models/CatalogSettings");
const ProcessedEmail = require("./models/ProcessedEmail");
const { claimEmail } = require("./processedEmailGuard");

const {
  generateCatalogPdf,
} = require("./catalogService");

const {
  getUnreadMessages,
  getMessage,
  getHeader,
  extractMessageText,
  findAttachments,
  downloadAttachment,
  markAsRead,
  sendEmail,
  sendAutomaticInstructionsEmail,
  parseDressEmail,
  testParseOneEmail,
  isCatalogSubject,
  isDressRequestSubject,
  extractEmailAddress,
  validateAttachments,
} = require("./gmailService");

const app = express();
const PORT = process.env.PORT || 5000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const ADMIN_SECRET = process.env.ADMIN_SECRET;

if (!ADMIN_PASSWORD || !ADMIN_SECRET) {
  console.error(
    "Missing ADMIN_PASSWORD or ADMIN_SECRET in .env"
  );
  process.exit(1);
}

app.use(cors());
app.use(express.json());

const uploadsDir = path.join(__dirname, "uploads");

// Private catalog PDF storage
const catalogFilesDir = path.join(
  __dirname,
  "catalog-files"
);

if (!fs.existsSync(catalogFilesDir)) {
  fs.mkdirSync(catalogFilesDir, {
    recursive: true,
  });
}

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// =========================
// File Upload
// =========================

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },

  filename: (req, file, cb) => {
    const extension = path.extname(file.originalname);

    const fileName = `${Date.now()}-${Math.round(
      Math.random() * 1e9
    )}${extension}`;

    cb(null, fileName);
  },
});

const upload = multer({
  storage,

  limits: {
    fileSize: 10 * 1024 * 1024,
  },

  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ];

    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new Error(
          "ניתן להעלות תמונות או קובצי PDF בלבד"
        )
      );
    }
  },
});

// Dedicated private PDF upload
const catalogStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, catalogFilesDir);
  },

  filename: (req, file, cb) => {
    const filename =
      `catalog-${Date.now()}-${crypto.randomBytes(5).toString("hex")}.pdf`;

    cb(null, filename);
  },
});

const uploadCatalogPdf = multer({
  storage: catalogStorage,

  defParamCharset: "utf8",

  limits: {
    fileSize: 60 * 1024 * 1024,
  },

  fileFilter: (req, file, cb) => {
    const isPdf =
      file.mimetype === "application/pdf" &&
      path.extname(file.originalname).toLowerCase() === ".pdf";

    if (!isPdf) {
      return cb(
        new Error("ניתן להעלות קובצי PDF בלבד")
      );
    }

    cb(null, true);
  },
});

// =========================
// MongoDB
// =========================

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("Connected to MongoDB");

    app.listen(PORT, () => {
      console.log(
        `Server running on http://localhost:${PORT}`
      );
    });
  })
  .catch((error) => {
    console.error(
      "MongoDB connection error:",
      error
    );
  });

// =========================
// Admin Authentication
// =========================

function createAdminToken() {
  const expiresAt =
    Date.now() + 8 * 60 * 60 * 1000;

  const payload = `admin:${expiresAt}`;

  const signature = crypto
    .createHmac("sha256", ADMIN_SECRET)
    .update(payload)
    .digest("hex");

  return Buffer.from(
    `${payload}:${signature}`
  ).toString("base64url");
}

function verifyAdminToken(token) {
  try {
    if (
      typeof token !== "string" ||
      !token ||
      token.length > 2048
    ) {
      return false;
    }

    const decoded = Buffer.from(
      token,
      "base64url"
    ).toString("utf8");

    const parts = decoded.split(":");

    if (parts.length !== 3) {
      return false;
    }

    const [
      role,
      expiresAtString,
      signature,
    ] = parts;

    if (role !== "admin") {
      return false;
    }

    if (!/^\d+$/.test(expiresAtString)) {
      return false;
    }

    if (!/^[a-f0-9]{64}$/.test(signature)) {
      return false;
    }

    const expiresAt = Number(expiresAtString);

    if (
      !Number.isSafeInteger(expiresAt) ||
      expiresAt <= Date.now()
    ) {
      return false;
    }

    const payload = `admin:${expiresAt}`;

    const expectedSignature = crypto
      .createHmac("sha256", ADMIN_SECRET)
      .update(payload)
      .digest();

    const receivedSignature =
      Buffer.from(signature, "hex");

    if (
      receivedSignature.length !==
      expectedSignature.length
    ) {
      return false;
    }

    return crypto.timingSafeEqual(
      receivedSignature,
      expectedSignature
    );
  } catch (error) {
    return false;
  }
}

function requireAdmin(req, res, next) {
  const authorization =
    req.headers.authorization || "";

  if (
    !authorization.startsWith(
      "Bearer "
    )
  ) {
    return res.status(401).json({
      success: false,
      message: "נדרשת התחברות למנהל",
    });
  }

  const token =
    authorization.substring(7);

  if (!verifyAdminToken(token)) {
    return res.status(401).json({
      success: false,
      message:
        "ההרשאה אינה תקפה או שפג תוקפה",
    });
  }

  next();
}


// ========================================
// Secure Upload File Access
// ========================================

function resolveUploadPath(fileUrl) {
  if (
    typeof fileUrl !== "string" ||
    !fileUrl.startsWith("/uploads/")
  ) {
    return null;
  }

  const relativePath = fileUrl.substring(
    "/uploads/".length
  );

  const filePath = path.resolve(
    uploadsDir,
    relativePath
  );

  const relative = path.relative(
    uploadsDir,
    filePath
  );

  if (
    !relative ||
    relative.startsWith("..") ||
    path.isAbsolute(relative)
  ) {
    return null;
  }

  return filePath;
}

function sendUploadFile(fileUrl, res) {
  const filePath = resolveUploadPath(fileUrl);

  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({
      success: false,
      message: "הקובץ לא נמצא",
    });
  }

  return res.sendFile(filePath, (error) => {
    if (error && !res.headersSent) {
      console.error("Error sending upload:", error);

      res.status(500).json({
        success: false,
        message: "שגיאה בהצגת הקובץ",
      });
    }
  });
}

// Public image: approved dresses only
app.get(
  "/api/dresses/:id/image",
  async (req, res) => {
    try {
      const dress = await Dress.findOne({
        _id: req.params.id,
        status: "approved",
      });

      if (!dress) {
        return res.status(404).json({
          success: false,
          message: "השמלה לא נמצאה",
        });
      }

      return sendUploadFile(dress.imageUrl, res);
    } catch (error) {
      console.error("Public dress image error:", error);

      return res.status(400).json({
        success: false,
        message: "לא ניתן להציג את התמונה",
      });
    }
  }
);

// Admin image
app.get(
  "/api/admin/dresses/:id/image",
  requireAdmin,
  async (req, res) => {
    try {
      const dress = await Dress.findById(
        req.params.id
      );

      if (!dress) {
        return res.status(404).json({
          success: false,
          message: "השמלה לא נמצאה",
        });
      }

      return sendUploadFile(dress.imageUrl, res);
    } catch (error) {
      console.error("Admin dress image error:", error);

      return res.status(400).json({
        success: false,
        message: "לא ניתן להציג את התמונה",
      });
    }
  }
);

// Admin payment proof
app.get(
  "/api/admin/dresses/:id/payment-proof",
  requireAdmin,
  async (req, res) => {
    try {
      const dress = await Dress.findById(
        req.params.id
      );

      if (!dress || !dress.paymentProofUrl) {
        return res.status(404).json({
          success: false,
          message: "אסמכתת התשלום לא נמצאה",
        });
      }

      return sendUploadFile(
        dress.paymentProofUrl,
        res
      );
    } catch (error) {
      console.error("Payment proof access error:", error);

      return res.status(400).json({
        success: false,
        message: "לא ניתן להציג את אסמכתת התשלום",
      });
    }
  }
);

// ========================================
// Catalog Settings API
// ========================================

// Get current catalog settings
app.get(
  "/api/admin/catalog-settings",
  requireAdmin,
  async (req, res) => {
    try {
      const settings =
        await CatalogSettings.findOne();

      res.json({
        success: true,
        settings: settings || {
          mode: "uploaded_pdf",
          pdfPath: "",
          originalFilename: "",
        },
      });
    } catch (error) {
      console.error("Catalog settings error:", error);

      res.status(500).json({
        success: false,
        message: "שגיאה בטעינת הגדרות הקטלוג",
      });
    }
  }
);


// Upload catalog PDF
app.post(
  "/api/admin/catalog-settings/pdf",
  requireAdmin,
  uploadCatalogPdf.single("catalogPdf"),
  async (req, res) => {
    let newFilePath = req.file?.path;

    try {
      if (!req.file) {
        console.log("========== UPLOAD DEBUG ==========");

        console.log("Original name:");
        console.log(req.file.originalname);

        console.log("Original name JSON:");
        console.log(JSON.stringify(req.file.originalname));

        console.log("Original name HEX:");
        console.log(
          Buffer.from(req.file.originalname, "utf8").toString("hex")
        );

        console.log("==================================");
        return res.status(400).json({
          success: false,
          message: "לא נבחר קובץ PDF",
        });
      }

      console.log("========== CATALOG UPLOAD DEBUG ==========");
      console.log("Original filename:", req.file.originalname);
      console.log(
        "Original filename JSON:",
        JSON.stringify(req.file.originalname)
      );
      console.log(
        "Filename bytes:",
        Buffer.from(req.file.originalname).toString("hex")
      );
      console.log("==========================================");

      // Verify actual PDF signature
      const fileHeader = Buffer.alloc(5);

      const fd = fs.openSync(req.file.path, "r");

      try {
        fs.readSync(fd, fileHeader, 0, 5, 0);
      } finally {
        fs.closeSync(fd);
      }

      if (fileHeader.toString() !== "%PDF-") {
        fs.unlinkSync(req.file.path);
        newFilePath = null;

        return res.status(400).json({
          success: false,
          message: "הקובץ שהועלה אינו PDF תקין",
        });
      }

      const previousSettings =
        await CatalogSettings.findOne();

      const settings =
        await CatalogSettings.findOneAndUpdate(
          {},
          {
            $set: {
              pdfPath: req.file.filename,
              originalFilename: req.file.originalname,
            },
          },
          {
            new: true,
            upsert: true,
            setDefaultsOnInsert: true,
            runValidators: true,
          }
        );
        console.log("========== AFTER MONGODB SAVE ==========");
        console.log("Saved filename:", settings.originalFilename);
        console.log(
          "Saved filename JSON:",
          JSON.stringify(settings.originalFilename)
        );
        console.log("========================================");
      // Delete old PDF only after successful save
      if (
        previousSettings?.pdfPath &&
        previousSettings.pdfPath !== req.file.filename
      ) {
        const oldPath = path.join(
          catalogFilesDir,
          path.basename(previousSettings.pdfPath)
        );

        if (fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }

      res.json({
        success: true,
        message: "קובץ הקטלוג הועלה בהצלחה",
        settings,
      });

      newFilePath = null;
    } catch (error) {
      if (newFilePath && fs.existsSync(newFilePath)) {
        fs.unlinkSync(newFilePath);
      }

      console.error("Catalog PDF upload error:", error);

      res.status(500).json({
        success: false,
        message: "שגיאה בהעלאת קובץ הקטלוג",
      });
    }
  }
);

// Change catalog sending mode
app.put(
  "/api/admin/catalog-settings/mode",
  requireAdmin,
  async (req, res) => {
    try {
      const { mode } = req.body || {};

      if (!["uploaded_pdf", "automatic"].includes(mode)) {
        return res.status(400).json({
          success: false,
          message: "מצב קטלוג לא תקין",
        });
      }

      const currentSettings =
        await CatalogSettings.findOne();

      if (
        mode === "uploaded_pdf" &&
        !currentSettings?.pdfPath
      ) {
        return res.status(400).json({
          success: false,
          message: "יש להעלות קובץ PDF לפני בחירת מצב זה",
        });
      }

      const settings =
        await CatalogSettings.findOneAndUpdate(
          {},
          {
            $set: { mode },
          },
          {
            new: true,
            upsert: true,
            setDefaultsOnInsert: true,
            runValidators: true,
          }
        );

        console.log("========== CATALOG SETTINGS GET ==========");
        console.log("DB filename:", settings?.originalFilename);
        console.log(
          "DB filename JSON:",
          JSON.stringify(settings?.originalFilename)
        );
        console.log("==========================================");
      res.json({
        success: true,
        message: "הגדרות הקטלוג עודכנו",
        settings,
      });
    } catch (error) {
      console.error("Catalog mode error:", error);

      res.status(500).json({
        success: false,
        message: "שגיאה בעדכון מצב הקטלוג",
      });
    }
  }
);

// =========================
// General
// =========================

app.get("/", (req, res) => {
  res.json({
    message:
      "Dress Catalog API is running",
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
  });
});

// =========================
// Admin Login
// =========================

app.post(
  "/api/admin/login",
  (req, res) => {
    const { password } =
      req.body || {};

    if (
      !password ||
      password !== ADMIN_PASSWORD
    ) {
      return res.status(401).json({
        success: false,
        message: "סיסמה שגויה",
      });
    }

    const token =
      createAdminToken();

    res.json({
      success: true,
      message: "התחברת בהצלחה",
      token,
    });
  }
);

// =========================
// Create Dress
// =========================

app.post(
  "/api/dresses",
  upload.fields([
    {
      name: "image",
      maxCount: 1,
    },
    {
      name: "paymentProof",
      maxCount: 1,
    },
  ]),
  async (req, res) => {
    try {
      const imageFile =
        req.files?.image?.[0];

      const paymentProofFile =
        req.files?.paymentProof?.[0];

      const {
        name,
        color,
        size,
        price,
        uploaderName,
        phone,
        email,
        city,
        description,
        additionalDetails,
      } = req.body || {};

      if (!imageFile) {
        return res.status(400).json({
          success: false,
          message:
            "יש להעלות תמונה של השמלה",
        });
      }

      if (!paymentProofFile) {
        return res.status(400).json({
          success: false,
          message:
            "יש להעלות אסמכתא לתשלום",
        });
      }

      const numericPrice =
        Number(price);

      if (
        Number.isNaN(numericPrice) ||
        numericPrice < 0 ||
        numericPrice > 400
      ) {
        return res.status(400).json({
          success: false,
          message:
            "המחיר יכול להיות עד 400 ₪",
        });
      }

      const dress = new Dress({
        name,
        color,
        size,
        price: numericPrice,
        ownerName: uploaderName,
        phone,
        email,
        city,
        description,
        additionalDetails,

        imageUrl: `/uploads/${imageFile.filename}`,

        paymentProofUrl: `/uploads/${paymentProofFile.filename}`,

        status: "pending",
      });

      const savedDress =
        await dress.save();

      res.status(201).json({
        success: true,
        message:
          "הבקשה התקבלה וממתינה לבדיקה ואישור",
        dress: savedDress,
      });
    } catch (error) {
      console.error(
        "Error saving dress:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "אירעה שגיאה בשמירת השמלה",
      });
    }
  }
);

// =========================
// Get Approved Dresses
// =========================

app.get(
  "/api/dresses",
  async (req, res) => {
    try {
      const dresses =
        await Dress.find({
          status: "approved",
        }).sort({
          createdAt: -1,
        });

      const adminDresses = dresses.map((dress) => {
      const item = dress.toObject();

      return {
        ...item,
        imageUrl: `/api/admin/dresses/${item._id}/image`,
      };
    });

    res.json(adminDresses);
    } catch (error) {
      console.error(
        "Error fetching dresses:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "אירעה שגיאה בטעינת השמלות",
      });
    }
  }
);

// =========================
// Get Admin Dresses
// =========================

app.get(
  "/api/admin/dresses",
  requireAdmin,
  async (req, res) => {
    try {
      const dresses =
        await Dress.find().sort({
          createdAt: -1,
        });

      const adminDresses = dresses.map((dress) => {
        const item = dress.toObject();

        return {
          ...item,
          imageUrl: `/api/admin/dresses/${item._id}/image`,
        };
      });

      res.json(adminDresses);
    } catch (error) {
      console.error(
        "Error fetching admin dresses:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "אירעה שגיאה בטעינת השמלות",
      });
    }
  }
);

// =========================
// Approve Dress
// =========================

app.put(
  "/api/admin/dresses/:id/approve",
  requireAdmin,
  async (req, res) => {
    try {
      const { id } =
        req.params;

      const dress =
        await Dress.findById(id);

      if (!dress) {
        return res.status(404).json({
          success: false,
          message:
            "השמלה לא נמצאה",
        });
      }

      dress.status =
        "approved";

      const updatedDress =
        await dress.save();

      res.json({
        success: true,
        message:
          "השמלה אושרה והוצגה בקטלוג",
        dress: updatedDress,
      });
    } catch (error) {
      console.error(
        "Error approving dress:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "אירעה שגיאה באישור השמלה",
      });
    }
  }
);

// =========================
// Update Dress
// =========================

app.put(
  "/api/dresses/:id",
  requireAdmin,
  upload.single("image"),
  async (req, res) => {
    try {
      const { id } =
        req.params;

      const {
        name,
        color,
        size,
        price,
        uploaderName,
        phone,
        email,
        city,
        description,
        additionalDetails,
      } = req.body || {};

      const numericPrice =
        Number(price);

      if (
        Number.isNaN(numericPrice) ||
        numericPrice < 0 ||
        numericPrice > 400
      ) {
        return res.status(400).json({
          success: false,
          message:
            "המחיר יכול להיות עד 400 ₪",
        });
      }

      const dress =
        await Dress.findById(id);

      if (!dress) {
        return res.status(404).json({
          success: false,
          message:
            "השמלה לא נמצאה",
        });
      }

      dress.name = name;
      dress.color = color;
      dress.size = size;
      dress.price =
        numericPrice;
      dress.ownerName =
        uploaderName;
      dress.phone = phone;
      dress.email =
        email || "";
      dress.city = city;
      dress.description =
        description || "";
      dress.additionalDetails =
        additionalDetails || "";

      if (req.file) {
        if (dress.imageUrl) {
          const oldImagePath =
            path.join(
              __dirname,
              dress.imageUrl.replace(
                "/uploads/",
                "uploads/"
              )
            );

          if (
            fs.existsSync(
              oldImagePath
            )
          ) {
            fs.unlinkSync(
              oldImagePath
            );
          }
        }

        dress.imageUrl =
          `/uploads/${req.file.filename}`;
      }

      const updatedDress =
        await dress.save();

      res.json({
        success: true,
        message:
          "השמלה עודכנה בהצלחה",
        dress: updatedDress,
      });
    } catch (error) {
      console.error(
        "Error updating dress:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "אירעה שגיאה בעדכון השמלה",
      });
    }
  }
);

// =========================
// Delete Dress
// =========================

app.delete(
  "/api/dresses/:id",
  requireAdmin,
  async (req, res) => {
    try {
      const { id } =
        req.params;

      const dress =
        await Dress.findById(id);

      if (!dress) {
        return res.status(404).json({
          success: false,
          message:
            "השמלה לא נמצאה",
        });
      }

      // מחיקת תמונת השמלה
      if (dress.imageUrl) {
        const imagePath =
          path.join(
            __dirname,
            dress.imageUrl.replace(
              "/uploads/",
              "uploads/"
            )
          );

        if (
          fs.existsSync(
            imagePath
          )
        ) {
          fs.unlinkSync(
            imagePath
          );
        }
      }

      // מחיקת אסמכתא
      if (dress.paymentProofUrl) {
        const paymentProofPath =
          path.join(
            __dirname,
            dress.paymentProofUrl.replace(
              "/uploads/",
              "uploads/"
            )
          );

        if (
          fs.existsSync(
            paymentProofPath
          )
        ) {
          fs.unlinkSync(
            paymentProofPath
          );
        }
      }

      await Dress.findByIdAndDelete(
        id
      );

      res.json({
        success: true,
        message:
          "השמלה נמחקה בהצלחה",
      });
    } catch (error) {
      console.error(
        "Error deleting dress:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "אירעה שגיאה במחיקת השמלה",
      });
    }
  }
);

app.use((error, req, res, next) => {
  console.error("Server error:", error);

  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      success: false,
      message: "שגיאה בהעלאת הקובץ: " + error.message,
    });
  }

  if (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "אירעה שגיאה בשרת",
    });
  }

  next();
});

// =========================
// Process dress emails
// =========================

const emailUploadsDir = path.join(
  uploadsDir,
  "email"
);

if (!fs.existsSync(emailUploadsDir)) {
  fs.mkdirSync(emailUploadsDir, {
    recursive: true,
  });
}

function buildEmailAttachmentPath(filename) {
  const safeFilename = path.basename(
    filename || "attachment"
  );

  return path.join(
    emailUploadsDir,
    `${Date.now()}-${crypto.randomBytes(6).toString("hex")}-${safeFilename}`
  );
}

function safeDeleteFile(filePath) {
  if (!filePath) return;

  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (error) {
    console.error("Failed to delete temporary file:", filePath, error.message);
  }
}

// Extract value from lines such as:
// שם השמלה: שמלה כחולה
// צבע: כחול
// מידה: 40
function extractField(text, names) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    for (const name of names) {
      const escapedName = name.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
      );

      const regex = new RegExp(
        `^${escapedName}\\s*[:：-]\\s*(.+)$`,
        "i"
      );

      const match = line.match(regex);

      if (match) {
        return match[1].trim();
      }
    }
  }

  return "";
}

// Find an attachment by MIME type
function findAttachmentByType(
  attachments,
  predicate
) {
  return attachments.find(predicate);
}

async function processDressEmail(
  messageId
) {
  const fullMessage =
    await getMessage(messageId);

  const subject = getHeader(
    fullMessage,
    "Subject"
  );

  const from = getHeader(
    fullMessage,
    "From"
  );

  const text =
    extractMessageText(fullMessage);

  const attachments =
    findAttachments(fullMessage);

  console.log(
    `Processing Gmail message ${messageId}`
  );

  console.log("Subject:", subject);
  console.log("From:", from);
  console.log(
    "Attachments:",
    attachments.map((item) => ({
      filename: item.filename,
      mimeType: item.mimeType,
      size: item.size,
    }))
  );

  // We only process messages containing
  // at least two relevant files:
  // one dress image + one payment proof.
  const imageAttachment =
    findAttachmentByType(
      attachments,
      (attachment) =>
        [
          "image/jpeg",
          "image/png",
          "image/webp",
        ].includes(
          attachment.mimeType
        )
    );

  const paymentAttachment =
    findAttachmentByType(
      attachments,
      (attachment) =>
        attachment.mimeType ===
          "application/pdf" ||
        [
          "image/jpeg",
          "image/png",
          "image/webp",
        ].includes(
          attachment.mimeType
        )
    );

  if (
    !imageAttachment ||
    !paymentAttachment ||
    imageAttachment.attachmentId ===
      paymentAttachment.attachmentId
  ) {
    return {
      processed: false,
      reason:
        "לא נמצאו גם תמונת שמלה וגם אסמכתא נפרדת",
    };
  }

  // =========================
  // Extract dress information
  // =========================

  const name = extractField(text, [
    "שם השמלה",
    "שם שמלה",
  ]);

  const color = extractField(text, [
    "צבע",
    "צבע השמלה",
  ]);

  const size = extractField(text, [
    "מידה",
    "מידות",
  ]);

  const priceText = extractField(text, [
    "מחיר",
    "מחיר השכרה",
  ]);

  const phone = extractField(text, [
    "טלפון",
    "מספר טלפון",
    "טלפון ליצירת קשר",
  ]);

  const email = extractField(text, [
    "אימייל",
    "מייל",
    "דוא״ל",
    "דוא\"ל",
  ]);

  const city = extractField(text, [
    "עיר",
    "עיר מגורים",
  ]);

  const ownerName = extractField(text, [
    "שם",
    "שם המשכיר/ה",
    "שם המשכירה",
    "שם בעלת השמלה",
  ]);

  const description = extractField(text, [
    "תיאור",
    "תיאור השמלה",
  ]);

  const additionalDetails =
    extractField(text, [
      "פרטים נוספים",
      "הערות",
      "הערות נוספות",
    ]);

  // =========================
  // Basic validation
  // =========================

  if (
    !name ||
    !color ||
    !size ||
    !priceText ||
    !phone ||
    !city
  ) {
    return {
      processed: false,
      reason:
        "חסרים פרטי שמלה נדרשים בגוף המייל",
      missingFields: {
        name: !name,
        color: !color,
        size: !size,
        price: !priceText,
        phone: !phone,
        city: !city,
      },
    };
  }

  const numericPrice = Number(
    priceText.replace(/[^\d.]/g, "")
  );

  if (
    Number.isNaN(numericPrice) ||
    numericPrice < 0 ||
    numericPrice > 400
  ) {
    return {
      processed: false,
      reason:
        "המחיר במייל אינו תקין או גדול מ־400 ₪",
    };
  }

  // =========================
  // Download files
  // =========================

  const timestamp = Date.now();

  const imageExtension =
    path.extname(
      imageAttachment.filename
    ) || ".jpg";

  const paymentExtension =
    path.extname(
      paymentAttachment.filename
    ) ||
    (paymentAttachment.mimeType ===
    "application/pdf"
      ? ".pdf"
      : ".jpg");

  const imageFilename =
    `${timestamp}-email-image${imageExtension}`;

  const paymentFilename =
    `${timestamp}-email-payment${paymentExtension}`;

  const imagePath = path.join(
    emailUploadsDir,
    imageFilename
  );

  const paymentPath = path.join(
    emailUploadsDir,
    paymentFilename
  );

  await downloadAttachment(
    messageId,
    imageAttachment.attachmentId,
    imagePath
  );

  await downloadAttachment(
    messageId,
    paymentAttachment.attachmentId,
    paymentPath
  );

  // =========================
  // Save to MongoDB
  // =========================

  const dress = new Dress({
    name,
    color,
    size,
    price: numericPrice,

    // If the email contains a specific
    // owner name, use it.
    // Otherwise use the sender name
    // from the email header.
    ownerName:
      ownerName ||
      from.split("<")[0].replace(
        /"/g,
        ""
      ).trim(),

    phone,

    email:
      email ||
      (() => {
        const match =
          from.match(
            /<([^>]+)>/
          );

        return match
          ? match[1]
          : "";
      })(),

    city,

    description:
      description || "",

    additionalDetails:
      additionalDetails || "",

    imageUrl:
      `/uploads/email/${imageFilename}`,

    paymentProofUrl:
      `/uploads/email/${paymentFilename}`,

    status: "pending",
  });

  const savedDress =
    await dress.save();

  // Only mark the email as read
  // after the database save succeeded.
  await markAsRead(messageId);

  return {
    processed: true,
    dress: savedDress,
  };
}

// =========================
// Process unread dress emails
// =========================

async function processUnreadDressEmails() {
  const messages =
    await getUnreadMessages(20);

  const results = [];

  for (const message of messages) {
    try {
      const result =
        await processDressEmail(
          message.id
        );

      results.push({
        messageId: message.id,
        ...result,
      });
    } catch (error) {
      console.error(
        `Error processing message ${message.id}:`,
        error
      );

      results.push({
        messageId: message.id,
        processed: false,
        reason:
          error.message ||
          "שגיאה בעיבוד המייל",
      });
    }
  }

  return results;
}

async function markCorrectionEmailSent(messageId) {
  const result = await ProcessedEmail.updateOne(
    { messageId, status: "processing" },
    {
      $set: {
        status: "correction_email_sent",
        processedAt: new Date(),
      },
    }
  );

  if (result.modifiedCount !== 1) {
    throw new Error(
      `Could not mark correction email as sent for ${messageId}`
    );
  }
}

// =========================
// Process one Gmail message
// =========================

async function processGmailMessageInternal(messageId) {
  try {
    const message = await getMessage(messageId);

    const from = getHeader(message, "From") || "";
    const subject = getHeader(message, "Subject") || "";
    const text = extractMessageText(message) || "";
    const attachments = findAttachments(message);

    console.log("\n========================================");
    console.log("מעבד מייל:", messageId);
    console.log("From:", from);
    console.log("Subject:", subject);
    console.log("Attachments:", attachments.length);
    console.log("========================================");

    // ========================================
    // 1. בדיקת נושא המייל
    // ========================================

    const normalizedSubject = subject.trim().toLowerCase();

    const catalogRequest = isCatalogSubject(subject);

    const dressRequest = isDressRequestSubject(subject);

    const contactRequest = normalizedSubject.includes("יצירת קשר");

    console.log("בדיקת נושא:");
    console.log("  catalogRequest:", catalogRequest);
    console.log("  dressRequest:", dressRequest);
    console.log("  contactRequest:", contactRequest);

    // ========================================
    // 2. יצירת קשר
    // ========================================
    // "יצירת קשר" הוא נושא תקין בפני עצמו.
    // לא שולחים במקרה הזה הודעת הוראות אוטומטית.

    if (contactRequest) {
      console.log("זוהתה בקשת יצירת קשר");

      await markAsRead(messageId);

      return {
        messageId,
        action: "contact",
        success: true,
        reason: "בקשת יצירת קשר"
      };
    }

    // ========================================
    // 3. נושא לא מוכר
    // ========================================
    // אם אין לא בקשת קטלוג ולא הוספת שמלה,
    // שולחים אוטומטית הוראות לשולח.

    if (!catalogRequest && !dressRequest) {
  console.log(
    "נושא לא מוכר - מדלגים ללא שליחת הודעה וללא סימון כנקרא"
  );

  return {
    messageId,
    action: "ignored",
    success: false,
    reason: "נושא המייל אינו מזוהה"
  };
}

    // ========================================
    // 4. בקשת קטלוג
    // ========================================

    // Parse the email once, before routing
    const parsed = parseDressEmail({
      from,
      subject,
      text,
      attachments
    });

    
if (catalogRequest) {
  // ---------------------------------------------------------
  // 1. זיהוי כתובת המייל של השולח
  // ---------------------------------------------------------

  const senderEmail =
    parsed?.senderEmail || extractEmailAddress(from);

  if (!senderEmail) {
    return {
      processed: false,
      action: "catalog_error",
      reason: "לא נמצאה כתובת אימייל של השולח",
    };
  }

  // ---------------------------------------------------------
  // 2. טעינת הגדרות הקטלוג מ-MongoDB
  // ---------------------------------------------------------

  const settings = await CatalogSettings.findOne();

  console.log("========== CATALOG SETTINGS GET ==========");
  console.log("Filename:", settings?.originalFilename);
  console.log(
    "Filename JSON:",
    JSON.stringify(settings?.originalFilename)
  );
  console.log(
    "Filename HEX:",
    settings
      ? Buffer.from(settings.originalFilename, "utf8").toString("hex")
      : "NO SETTINGS"
  );
  console.log("==========================================");

  const catalogMode = settings?.mode || "uploaded_pdf";

  let pdfPath;
  let pdfFilename;
  let dressesCount = null;
  let temporaryPdf = false;

  try {
    // -------------------------------------------------------
    // מצב א': שליחת PDF שהועלה דרך מסך הניהול
    // -------------------------------------------------------

    if (catalogMode === "uploaded_pdf") {
      if (!settings?.pdfPath) {
        return {
          processed: false,
          action: "catalog_error",
          reason: "לא הועלה עדיין קובץ PDF לקטלוג",
        };
      }

      const safeFilename = path.basename(settings.pdfPath);

      pdfPath = path.join(
        catalogFilesDir,
        safeFilename
      );

      if (!fs.existsSync(pdfPath)) {
        return {
          processed: false,
          action: "catalog_error",
          reason: "קובץ הקטלוג השמור לא נמצא בשרת",
        };
      }

      pdfFilename = path.basename(
        settings.originalFilename || "קטלוג_השמלות.pdf"
      );

      console.log("שולח קטלוג PDF שהועלה:", pdfFilename);
    }

    // -------------------------------------------------------
    // מצב ב': יצירת PDF אוטומטית מהשמלות המאושרות
    // -------------------------------------------------------

    else if (catalogMode === "automatic") {
      const dresses = await Dress.find({
        status: "approved",
      }).sort({
        createdAt: -1,
      });

      dressesCount = dresses.length;

      console.log(
        `Creating catalog with ${dresses.length} approved dresses`
      );

      const tempDir = path.join(
        __dirname,
        "temp"
      );

      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, {
          recursive: true,
        });
      }

      const pdfFilenameInternal =
        `catalog-${Date.now()}.pdf`;

      pdfPath = path.join(
        tempDir,
        pdfFilenameInternal
      );

      temporaryPdf = true;

      await generateCatalogPdf(
        dresses,
        pdfPath,
        uploadsDir
      );

      pdfFilename = "קטלוג_השמלות.pdf";

      console.log("נוצר קטלוג אוטומטי בהצלחה");
    }

    // -------------------------------------------------------
    // מצב לא מוכר
    // -------------------------------------------------------

    else {
      return {
        processed: false,
        action: "catalog_error",
        reason: "מצב הקטלוג שהוגדר אינו תקין",
      };
    }

    // -------------------------------------------------------
    // 3. שליחת המייל עם הקטלוג
    // -------------------------------------------------------

    await sendEmail({
      to: senderEmail,

      subject: "קטלוג השמלות",

      text:
        "שלום,\n\n" +
        "מצורף קטלוג השמלות שלנו.\n\n" +
        "תודה!\n" +
        "שמלות ערב",

      attachments: [
        {
          path: pdfPath,
          filename: pdfFilename,
          mimeType: "application/pdf",
        },
      ],
    });

    // -------------------------------------------------------
    // 4. סימון המייל כנקרא רק לאחר שליחה מוצלחת
    // -------------------------------------------------------

    await markAsRead(messageId);

    console.log(
      `Catalog sent successfully to ${senderEmail}`
    );

    return {
      processed: true,
      action: "catalog_sent",
      senderEmail,
      catalogMode,
      dressesCount,
    };

  } finally {
    // מוחקים רק PDF זמני שנוצר אוטומטית.
    // PDF שהועלה דרך הניהול נשאר שמור בשרת.

    if (
      temporaryPdf &&
      pdfPath &&
      fs.existsSync(pdfPath)
    ) {
      fs.unlinkSync(pdfPath);

      console.log("Temporary catalog PDF deleted.");
    }
  }
}

    // ========================================
    // 5. הוספת שמלה
    // ========================================

    if (dressRequest) {
      console.log("זוהתה בקשה להוספת שמלה");

      console.log("תוצאת parsing:", parsed.type);

      // ========================================
      // 5.1 אם משום מה לא הצלחנו לזהות שמלה
      // ========================================

      if (!parsed || parsed.type === "ignore") {
        console.log(
          "המייל מסווג כ-ignore למרות שנושא המייל הוא הוספת שמלה"
        );

        await markAsRead(messageId);

        return {
          messageId,
          action: "ignore",
          success: true,
          reason:
            parsed?.reason ||
            "לא נמצאו מספיק פרטים לזיהוי שמלה"
        };
      }

      // ========================================
      // 5.2 בדיקת שמלות
      // ========================================

      if (parsed.type !== "dress_submission") {
        console.log(
          "סוג parsing לא צפוי:",
          parsed.type
        );

        await markAsRead(messageId);

        return {
          messageId,
          action: "ignore",
          success: false,
          reason: "סוג בקשה לא צפוי"
        };
      }

            // ========================================
      // 5.2.1 בדיקת פרטים וקבצים לפני שמירה
      // ========================================

      const dresses = parsed.dresses || [];

      const correctionReasons = [];

      if (dresses.length !== 1) {
        correctionReasons.push(
          "יש לשלוח מייל נפרד עבור כל שמלה. בכל מייל יש לכלול שמלה אחת בלבד."
        );
      }

      if (parsed.readyForSubmission === false) {
        correctionReasons.push(
          ...(parsed.attachmentValidation?.errors || [])
        );
      }

      if (
        dresses.length !== 1 ||
        parsed.readyForSubmission === false
      ) {
        const senderEmail =
          parsed.senderEmail || extractEmailAddress(from);

        if (!senderEmail) {
          throw new Error(
            "לא נמצאה כתובת מייל לשליחת הודעת תיקון"
          );
        }

        await sendAutomaticInstructionsEmail(
          senderEmail,
          parsed.missingFields || [],
          correctionReasons
        );

        await markCorrectionEmailSent(messageId);

        await markAsRead(messageId);

        return {
          messageId,
          action: "correction_email_sent",
          success: true,
          reason: "נשלחה הודעת תיקון לשולח"
        };
      }

      if (!dresses.length) {
        console.log("לא נמצאו שמלות במייל");

        await markAsRead(messageId);

        return {
          messageId,
          action: "ignore",
          success: true,
          reason: "לא נמצאו פרטי שמלה"
        };
      }

      console.log(
        "נמצאו",
        dresses.length,
        "שמלות"
      );

            // ========================================
      // בדיקה אילו שמלות כבר נשמרו מהמייל הזה
      // ========================================

      const alreadySavedDresses = [];
      const dressesToSave = [];

      for (let i = 0; i < dresses.length; i++) {
        const existingDress = await Dress.findOne({
          sourceEmailId: messageId,
          sourceDressIndex: i,
        });

        if (existingDress) {
          alreadySavedDresses.push(existingDress);

          console.log(
            `שמלה ${i + 1} כבר קיימת במסד הנתונים`,
            existingDress._id
          );
        } else {
          dressesToSave.push({
            dress: dresses[i],
            index: i,
          });
        }
      }

      // אם כל השמלות כבר נשמרו, אין צורך לשמור אותן שוב
      if (dressesToSave.length === 0) {
        await markAsRead(messageId);

        return {
          messageId,
          action: "dress_submission",
          success: true,
          savedCount: 0,
          alreadySavedCount: alreadySavedDresses.length,
          totalCount: dresses.length,
          dressIds: alreadySavedDresses.map(
            (dress) => dress._id
          ),
        };
      }

      // ========================================
      // 5.3 בדיקת קבצים מצורפים
      // ========================================

      const attachmentValidation =
        validateAttachments(
          attachments,
          dresses.length
        );

      console.log(
        "תוצאת בדיקת attachments:",
        attachmentValidation
      );

      if (!attachmentValidation.valid) {
        console.log(
          "קבצים מצורפים לא תקינים:",
          attachmentValidation.errors
        );

        const senderEmail =
          parsed.senderEmail || extractEmailAddress(from);

        if (!senderEmail) {
          throw new Error(
            "לא נמצאה כתובת מייל לשליחת הודעת תיקון"
          );
        }

        await sendAutomaticInstructionsEmail(
          senderEmail,
          parsed.missingFields || [],
          attachmentValidation.errors || []
        );

        await markCorrectionEmailSent(messageId);

        await markAsRead(messageId);

        return {
          messageId,
          action: "correction_email_sent",
          success: true,
          reason: "נשלחה הודעת תיקון בגלל קבצים מצורפים לא תקינים"
        };
      }

      // ========================================
      // 5.4 תמונות ואסמכתאות
      // ========================================

      /*
       * validateAttachments() אצלך מחזירה:
       *
       * images
       * paymentProof
       *
       * ולכן משתמשים ב-images[0]
       * ולא ב-attachmentValidation.image
       */

      const imageAttachments =
        attachmentValidation.images || [];

      const paymentProofAttachment =
        attachmentValidation.paymentProof || null;

      // ========================================
      // 5.5 בדיקה שיש תמונה לכל שמלה
      // ========================================

      if (imageAttachments.length < dresses.length) {
        console.log("אין מספיק תמונות עבור כל השמלות");

        const senderEmail =
          parsed.senderEmail || extractEmailAddress(from);

        if (!senderEmail) {
          throw new Error(
            "לא נמצאה כתובת מייל לשליחת הודעת תיקון"
          );
        }

        await sendAutomaticInstructionsEmail(
          senderEmail,
          parsed.missingFields || [],
          ["יש לצרף תמונה אחת בדיוק עבור השמלה."]
        );

        await markCorrectionEmailSent(messageId);

        await markAsRead(messageId);

        return {
          messageId,
          action: "correction_email_sent",
          success: true,
          reason: "נשלחה הודעת תיקון בגלל תמונה חסרה"
        };
      }
      // ========================================
      // 5.6 שמירת שמלות חדשות בלבד
      // ========================================

      const savedDresses = [];
      const failedDresses = [];

      // אם כבר נשמרה שמלה מאותו מייל, נשתמש באסמכתה שלה
      // במקום להוריד שוב את אותו קובץ.
      let paymentProofUrl =
        alreadySavedDresses.find(
          (dress) => dress.paymentProofUrl
        )?.paymentProofUrl || null;

      // מורידים אסמכתה רק אם אין אסמכתה משמלה שכבר נשמרה.
      if (!paymentProofUrl && paymentProofAttachment) {
        const paymentProofPath = buildEmailAttachmentPath(
          paymentProofAttachment.filename
        );

        await downloadAttachment(
          messageId,
          paymentProofAttachment.attachmentId,
          paymentProofPath
        );

        paymentProofUrl =
          `/uploads/email/${path.basename(paymentProofPath)}`;

        console.log("אסמכתת התשלום נשמרה:", paymentProofPath);
      }

      for (const item of dressesToSave) {
        const { dress, index } = item;

        console.log(
          `מעבד שמלה ${index + 1}/${dresses.length}:`,
          dress
        );

        let imagePath = null;

        try {
          const imageAttachment = imageAttachments[index];

          if (!imageAttachment) {
            throw new Error(`לא נמצאה תמונה לשמלה ${index + 1}`);
          }

          imagePath = buildEmailAttachmentPath(
            imageAttachment.filename
          );

          await downloadAttachment(
            messageId,
            imageAttachment.attachmentId,
            imagePath
          );

          const dressData = {
            name: dress.name,
            color: dress.color,
            size: dress.size,
            price: Number(dress.price),
            ownerName:
              dress.ownerName ||
              dress.uploaderName ||
              extractSenderName(from) ||
              "לא צוין",
            phone: dress.phone,
            city: dress.city,
            email:
              dress.email ||
              extractEmailAddress(from) ||
              "",
            description: dress.description || "",
            additionalDetails: dress.additionalDetails || "",
            imageUrl: `/uploads/email/${path.basename(imagePath)}`,
            paymentProofUrl: paymentProofUrl || "",
            status: "pending",
            sourceEmailId: messageId,
            sourceDressIndex: index,
          };

          if (
            Number.isNaN(dressData.price) ||
            dressData.price < 0 ||
            dressData.price > 400
          ) {
            throw new Error(`מחיר לא תקין לשמלה ${index + 1}`);
          }

          const newDress = await Dress.create(dressData);

          savedDresses.push(newDress);

          console.log(
            `שמלה ${index + 1} נשמרה בהצלחה:`,
            newDress._id
          );

        } catch (saveError) {
          // במקרה של שמירה מקבילה, נבדוק אם השמלה כבר נוצרה.
          if (saveError.code === 11000) {
            const existingDress = await Dress.findOne({
              sourceEmailId: messageId,
              sourceDressIndex: index,
            });

            if (existingDress) {
              alreadySavedDresses.push(existingDress);

              safeDeleteFile(imagePath);

              continue;
            }
          }

          console.error(
            `שגיאה בשמירת שמלה ${index + 1}:`,
            saveError
          );

          failedDresses.push({
            index,
            reason: saveError.message || "שגיאה לא ידועה",
          });

          safeDeleteFile(imagePath);
        }
      }

      // ========================================
      // 5.7 סיום עיבוד
      // ========================================

      if (failedDresses.length > 0) {
        return {
          messageId,
          action: "dress_submission",
          success: false,
          reason: "חלק מהשמלות לא נשמרו",
          savedCount: savedDresses.length,
          alreadySavedCount: alreadySavedDresses.length,
          failedDresses,
        };
      }

      await markAsRead(messageId);

      console.log(
        `הסתיים עיבוד המייל. נשמרו ${savedDresses.length} שמלות חדשות; ${alreadySavedDresses.length} כבר היו שמורות.`
      );

      return {
        messageId,
        action: "dress_submission",
        success: true,
        savedCount: savedDresses.length,
        alreadySavedCount: alreadySavedDresses.length,
        totalCount: dresses.length,
        dressIds: [
          ...alreadySavedDresses.map((dress) => dress._id),
          ...savedDresses.map((dress) => dress._id),
        ],
      };
    }

    // ========================================
    // 6. fallback
    // ========================================

    await markAsRead(messageId);

    return {
      messageId,
      action: "ignore",
      success: true,
      reason: "לא נמצאה פעולה מתאימה"
    };

  } catch (error) {
    console.error(
      `שגיאה בעיבוד מייל ${messageId}:`,
      error
    );

    /*
     * בכוונה לא מסמנים כאן כ-read.
     * אם הייתה שגיאת מערכת אמיתית, המייל יישאר
     * unread ונוכל לנסות לעבד אותו שוב.
     */

    return {
      messageId,
      action: "error",
      success: false,
      error: error.message
    };
  }
}

async function processGmailMessage(messageId) {
  if (process.env.DRY_RUN === "true") {
    console.log(
      `[DRY_RUN] Processing blocked for message ${messageId}`
    );

    return {
      messageId,
      action: "dry_run_blocked",
      success: false,
      reason: "DRY_RUN פעיל — לא בוצע עיבוד של המייל",
    };
  }

  const claim = await claimEmail(messageId);

  if (!claim.claimed) {
    console.log(
      `Email ${messageId} skipped: status=${claim.status}`
    );

    return {
      messageId,
      action: "duplicate_skipped",
      success: false,
      reason: `Email already has status: ${claim.status}`,
    };
  }

  try {
    const result =
      await processGmailMessageInternal(messageId);

      const shouldRetry =
      result?.action === "error" ||
      result?.action === "catalog_error" ||
      (
        result?.action === "dress_submission" &&
        result?.success === false
      );

    const status = shouldRetry
    ? "failed"
    : result?.action === "correction_email_sent"
      ? "correction_email_sent"
      : result?.action === "needs_info"
        ? "needs_info"
        : "completed";

    await ProcessedEmail.updateOne(
      { messageId, status: "processing" },
      {
        $set: {
          status,
          processedAt: shouldRetry ? null : new Date(),
        },
      }
    );

    return result;
  } catch (error) {
    await ProcessedEmail.updateOne(
      { messageId, status: "processing" },
      {
        $set: {
          status: "failed",
          processedAt: null,
        },
      }
    );

    throw error;
  }
}

// =========================
// Process unread Gmail messages
// =========================

async function processUnreadGmailMessages() {
  const messages =
    await getUnreadMessages(20);

  const results = [];

  for (const message of messages) {
    try {
      const result =
        await processGmailMessage(message.id);

      results.push({
        messageId: message.id,
        ...result,
      });

    } catch (error) {
      console.error(
        `Error processing Gmail message ${message.id}:`,
        error
      );

      results.push({
        messageId: message.id,
        processed: false,
        action: "error",
        reason:
          error.message ||
          "שגיאה בעיבוד המייל",
      });
    }
  }

  return results;
}

// =========================
// Process one specific catalog email
// =========================

app.post(
  "/api/gmail/process-one",
  requireAdmin,
  async (req, res) => {
    try {
      const { messageId } = req.body || {};

      if (
        typeof messageId !== "string" ||
        !/^[a-zA-Z0-9_-]{8,40}$/.test(messageId)
      ) {
        return res.status(400).json({
          success: false,
          message: "מזהה הודעה לא תקין",
        });
      }

      // Fetch and verify the exact message before processing
      const message = await getMessage(messageId);

      const from = getHeader(message, "From") || "";
      const subject = getHeader(message, "Subject") || "";
      const senderEmail = extractEmailAddress(from);

      if (
        senderEmail?.toLowerCase() !== "m4126521@gmail.com" ||
        !isCatalogSubject(subject)
      ) {
        return res.status(400).json({
          success: false,
          message: "ההודעה אינה בקשת הקטלוג המיועדת לבדיקה",
        });
      }

      const result = await processGmailMessage(messageId);

      return res.json({
        success: true,
        result,
      });
    } catch (error) {
      console.error("Single Gmail processing error:", error);

      return res.status(500).json({
        success: false,
        message: "שגיאה בעיבוד ההודעה",
        error: error.message,
      });
    }
  }
);

// =========================
// Manual Gmail processing
// =========================

app.post(
  "/api/gmail/process-dresses",
  requireAdmin,
  async (req, res) => {
    try {
      const results =
        await processUnreadGmailMessages();

      res.json({
        success: true,
        count: results.length,
        results,
      });

    } catch (error) {
      console.error(
        "Gmail processing error:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "אירעה שגיאה בעיבוד המיילים",
        error: error.message,
      });
    }
  }
);

// =========================
// Gmail Test
// =========================

app.get("/api/gmail/test", requireAdmin, async (req, res) => {
  try {
    const messages = await getUnreadMessages(10);

    const results = [];

    for (const message of messages) {
      const fullMessage = await getMessage(message.id);

      results.push({
        id: message.id,
        from: getHeader(fullMessage, "From"),
        to: getHeader(fullMessage, "To"),
        subject: getHeader(fullMessage, "Subject"),
        date: getHeader(fullMessage, "Date"),
        text: extractMessageText(fullMessage),
        attachments: findAttachments(fullMessage),
      });
    }

    res.json({
      success: true,
      count: results.length,
      messages: results,
    });
  } catch (error) {
    console.error("Gmail test error:", error);

    res.status(500).json({
      success: false,
      message: "שגיאה בחיבור ל-Gmail",
      error: error.message,
    });
  }
});

app.get("/api/gmail/test-parse", requireAdmin, async (req, res) => {
  try {
    const messages = await getUnreadMessages(20);
    const results = [];

    for (const message of messages) {
      const fullMessage = await getMessage(message.id);

      const from =
        getHeader(fullMessage, "From") || "";

      const subject =
        getHeader(fullMessage, "Subject") || "";

      const text =
        extractMessageText(fullMessage) || "";

      const attachments =
        findAttachments(fullMessage);

      const normalizedSubject =
        subject.trim().toLowerCase();

      const catalogRequest =
        isCatalogSubject(subject);

      const dressRequest =
        isDressRequestSubject(subject);

      const contactRequest =
        normalizedSubject.includes("יצירת קשר");

      let action = "";

      if (contactRequest) {
        action = "contact";
      } else if (catalogRequest) {
        action = "catalog_request";
      } else if (dressRequest) {
        action = "dress_submission";
      } else {
        action = "automatic_instructions";
      }

      results.push({
        id: message.id,
        from,
        subject,
        action,
        details: {
          catalogRequest,
          dressRequest,
          contactRequest,
        },
        attachments: attachments.map((attachment) => ({
          filename: attachment.filename,
          mimeType: attachment.mimeType,
          size: attachment.size,
        })),
      });
    }

    res.json({
      success: true,
      count: results.length,
      messages: results,
    });
  } catch (error) {
    console.error(
      "Gmail routing test error:",
      error
    );

    res.status(500).json({
      success: false,
      message: "שגיאה בבדיקת ניתוב המיילים",
      error: error.message,
    });
  }
});

app.post(
  "/api/gmail/test-parse-one",
  requireAdmin,
  async (req, res) => {
    try {
      const { messageId } = req.body || {};

      if (
        typeof messageId !== "string" ||
        !/^[a-zA-Z0-9_-]{8,40}$/.test(messageId)
      ) {
        return res.status(400).json({
          success: false,
          message: "מזהה הודעה לא תקין",
        });
      }

      const result = await testParseOneEmail(messageId);

      return res.json({
        success: true,
        result,
      });
    } catch (error) {
      console.error("Gmail dry-run parse error:", error);

      return res.status(500).json({
        success: false,
        message: "שגיאה בבדיקת פענוח המייל",
        error: error.message,
      });
    }
  }
);