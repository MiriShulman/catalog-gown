const fs = require("fs");
const path = require("path");
const { google } = require("googleapis");

const CREDENTIALS_PATH = path.join(__dirname, "credentials.json");
const TOKEN_PATH = path.join(__dirname, "token.json");

const SCOPES = [
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.send",
];

// ======================================================
// Gmail Authentication
// ======================================================

async function getAuthenticatedClient() {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error("credentials.json לא נמצא");
  }

  if (!fs.existsSync(TOKEN_PATH)) {
    throw new Error("token.json לא נמצא. צריך לבצע התחברות ל-Gmail");
  }

  const credentials = JSON.parse(
    fs.readFileSync(CREDENTIALS_PATH, "utf8")
  );

  const config = credentials.installed || credentials.web;

  if (!config) {
    throw new Error(
      "credentials.json לא מכיל installed או web"
    );
  }

  const { client_id, client_secret, redirect_uris } = config;

  const redirectUri =
    redirect_uris && redirect_uris.length > 0
      ? redirect_uris[0]
      : "http://localhost";

  const auth = new google.auth.OAuth2(
    client_id,
    client_secret,
    redirectUri
  );

  const token = JSON.parse(
    fs.readFileSync(TOKEN_PATH, "utf8")
  );

  auth.setCredentials(token);

  return auth;
}

// ======================================================
// Gmail Client
// ======================================================

async function getGmailClient() {
  const auth = await getAuthenticatedClient();

  return google.gmail({
    version: "v1",
    auth,
  });
}

// ======================================================
// Get unread messages
// ======================================================

async function getUnreadMessages(maxResults = 20) {
  const gmail = await getGmailClient();

  const response = await gmail.users.messages.list({
    userId: "me",
    q: "is:unread",
    maxResults,
  });

  return response.data.messages || [];
}

// ======================================================
// Get full message
// ======================================================

async function getMessage(messageId) {
  const gmail = await getGmailClient();

  const response = await gmail.users.messages.get({
    userId: "me",
    id: messageId,
    format: "full",
  });

  return response.data;
}

// ======================================================
// Mark message as read
// ======================================================

async function markAsRead(messageId) {
  const gmail = await getGmailClient();

  await gmail.users.messages.modify({
    userId: "me",
    id: messageId,
    requestBody: {
      removeLabelIds: ["UNREAD"],
    },
  });
}

// ======================================================
// Get header
// ======================================================

function getHeader(message, headerName) {
  const headers =
    message?.payload?.headers || [];

  const header = headers.find(
    (h) =>
      h.name.toLowerCase() ===
      headerName.toLowerCase()
  );

  return header ? header.value : "";
}

// ======================================================
// Decode Gmail Base64URL
// ======================================================

function decodeBase64Url(data) {
  if (!data) return "";

  try {
    return Buffer.from(
      data
        .replace(/-/g, "+")
        .replace(/_/g, "/"),
      "base64"
    ).toString("utf8");
  } catch (error) {
    console.error(
      "Base64 decode error:",
      error
    );

    return "";
  }
}

// ======================================================
// Strip HTML
// ======================================================

function stripHtml(html) {
  if (!html) return "";

  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s+/g, "\n")
    .trim();
}

// ======================================================
// Extract message text
// ======================================================

function extractNewMessageText(text) {
  if (!text) return "";

  let result = text;

  // חתימת Gmail של הודעה מועברת
  result = result.split(
    /---------- Forwarded message ---------/i
  )[0];

  // הודעות מצוטטות בשרשור:
  // כל מה שמתחיל בשורה עם ">" נחשב היסטוריה.
  const lines = result.split(/\r?\n/);
  const cleanLines = [];

  for (const line of lines) {
    if (/^\s*>/.test(line)) {
      break;
    }

    cleanLines.push(line);
  }

  result = cleanLines.join("\n");

  return result.trim();
}

function extractMessageText(message) {
  const plainParts = [];
  const htmlParts = [];

  function walk(part) {
    if (!part) return;

    const mimeType = part.mimeType || "";
    const bodyData = part.body?.data;

    if (bodyData) {
      const decoded = decodeBase64Url(bodyData);

      if (mimeType === "text/plain") {
        plainParts.push(decoded);
      }

      if (mimeType === "text/html") {
        htmlParts.push(decoded);
      }
    }

    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  }

  walk(message?.payload);

  if (plainParts.length > 0) {
    return plainParts.join("\n").trim();
  }

  if (htmlParts.length > 0) {
    return stripHtml(
      htmlParts.join("\n")
    );
  }

  // Gmail sometimes gives us useful text
  // only through snippet.
  if (message?.snippet) {
    return message.snippet.trim();
  }

  return "";
}

// ======================================================
// Find attachments
// ======================================================

function findAttachments(message) {
  const attachments = [];

  function walk(part) {
    if (!part) return;

    if (
      part.filename &&
      part.body?.attachmentId
    ) {
      attachments.push({
        filename: part.filename,
        mimeType: part.mimeType || "",
        attachmentId: part.body.attachmentId,
        size: part.body.size || 0,
      });
    }

    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  }

  walk(message?.payload);

  return attachments;
}

// ======================================================
// Download attachment
// ======================================================

async function downloadAttachment(
  messageId,
  attachmentId,
  outputPath
) {
  const gmail = await getGmailClient();

  const response =
    await gmail.users.messages.attachments.get({
      userId: "me",
      messageId,
      id: attachmentId,
    });

  const data = response.data.data;

  if (!data) {
    throw new Error(
      "לא התקבל תוכן עבור הקובץ המצורף"
    );
  }

  const buffer = Buffer.from(
    data
      .replace(/-/g, "+")
      .replace(/_/g, "/"),
    "base64"
  );

  fs.writeFileSync(
    outputPath,
    buffer
  );

  return outputPath;
}

// ======================================================
// Extract sender email
// ======================================================

function extractEmailAddress(from) {
  if (!from) return "";

  const match = from.match(
    /<([^>]+)>/
  );

  if (match) {
    return match[1].trim();
  }

  // אם אין < > ננסה למצוא כתובת רגילה
  const emailMatch = from.match(
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
  );

  return emailMatch
    ? emailMatch[0].trim()
    : "";
}

// ======================================================
// Extract sender display name
// ======================================================

function extractSenderName(from) {
  if (!from) return "";

  const match = from.match(
    /^"?([^"<]+)"?\s*</
  );

  if (match) {
    return match[1].trim();
  }

  return "";
}

// ======================================================
// Detect catalog request by subject
// ======================================================

function isCatalogSubject(subject) {
  const normalizedSubject = (subject || "")
    .trim()
    .toLowerCase();

  const hasCatalog =
    normalizedSubject.includes("קטלוג");

  const hasReceiveRequest =
    normalizedSubject.includes("לקבל") ||
    normalizedSubject.includes("קבלת");

  return hasCatalog && hasReceiveRequest;
}

// ======================================================
// Detect dress submission request by subject
// ======================================================

function isDressRequestSubject(subject) {
  const normalizedSubject = (subject || "")
    .trim()
    .toLowerCase();

  const patterns = [
    /הוספת\s+שמל(?:ה|ות)\s*(?:ל|ב)?\s*קטלוג/,
    /להוסיף\s+שמל(?:ה|ות)/,
    /הכנסת\s+שמל(?:ה|ות)\s*(?:ל|ב)?\s*קטלוג/,
    /להכניס\s+שמל(?:ה|ות)\s*(?:ל|ב)?\s*קטלוג/,
    /פרסום\s+שמל(?:ה|ות)\s*(?:ל|ב)?\s*קטלוג/,
    /לפרסם\s+שמל(?:ה|ות)\s*(?:ל|ב)?\s*קטלוג/
  ];

  return patterns.some(pattern =>
    pattern.test(normalizedSubject)
  );
}

// ======================================================
// Detect catalog request
// ======================================================

function isCatalogRequest(subject, text) {
  return isCatalogSubject(subject);
}

function isPaymentFollowup(subject, text) {
  const content = `${subject || ""}\n${text || ""}`.toLowerCase();

  const paymentPatterns = [
    "שלחתי אסמכתא",
    "שלחתי אישור",
    "שלחתי קבלה",
    "שלחתי העברה",
    "ביצעתי העברה",
    "ביצעתי תשלום",
    "העברתי",
    "העברה של",
    "העברתי לך",
    "שילמתי",
    "התשלום בוצע",
    "אסמכתא על העברה",
    "אישור על העברה",
    "אישור תשלום",
    "פרטי חשבון",
    "אעדכן אותך בטלפון",
    "יעדכן אותך בטלפון",
  ];

  return paymentPatterns.some(pattern =>
    content.includes(pattern.toLowerCase())
  );
}

function isGeneralInquiry(subject, text) {
  const content = `${subject || ""}\n${text || ""}`.trim();

  const inquiryPatterns = [
    "האם ניתן לשלוח",
    "אפשר לשלוח",
    "אפשר לפרסם",
    "האם אפשר לפרסם",
    "איך שולחים",
    "איך אפשר לשלוח",
    "איך לפרסם",
    "מה צריך לשלוח",
  ];

  return inquiryPatterns.some(pattern =>
    content.includes(pattern)
  );
}

// ======================================================
// Detect dress submission
// ======================================================

function isDressSubmission(
  subject,
  text,
  attachments
) {
    if (isDressRequestSubject(subject)) {
        return true;
    }
  const content =
    `${subject || ""}\n${text || ""}`
      .toLowerCase();

  // קודם כל: אם זו בבירור בקשת קטלוג,
  // לא נסווג אותה כשמלה.
  if (
    isCatalogRequest(
      subject,
      text
    )
  ) {
    return false;
  }

  const dressPatterns = [
    "לפרסום",
    "לפרסם",
    "פרסום שמלה",
    "פרסום שמלות",
    "שמלות להשכרה",
    "שמלה להשכרה",
    "מידות:",
    "מידה:",
    "מחיר:",
    "עיר:",
    "טלפון:",
    "ליצירת קשר",
    "קולקציה",
  ];

  const hasDressText =
    dressPatterns.some(
      (pattern) =>
        content.includes(
          pattern.toLowerCase()
        )
    );

  const hasAttachments =
    Array.isArray(attachments) &&
    attachments.length > 0;

  return (
    hasDressText ||
    (
      hasAttachments &&
      /שמלה|שמלות|פרסום|השכרה/i.test(
        content
      )
    )
  );
}

// ======================================================
// Extract phone number safely
// ======================================================

function extractPhone(text) {
  if (!text) return "";

  const patterns = [
    /\b05\d[-\s]?\d{3}[-\s]?\d{4}\b/,
    /\b0\d[-\s]?\d{3}[-\s]?\d{4}\b/,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);

    if (match) {
      return match[0]
        .replace(/[\s-]/g, "");
    }
  }

  return "";
}

// ======================================================
// Extract explicit field
// ======================================================

function extractField(
  text,
  labels
) {
  if (!text) return "";

  const labelPattern =
    labels.join("|");

  const regex = new RegExp(
    `(?:${labelPattern})\\s*[:\\-]\\s*([^\\n\\r]+)`,
    "i"
  );

  const match =
    text.match(regex);

  if (!match) return "";

  return match[1]
    .trim()
    .replace(/^["']|["']$/g, "");
}

// ======================================================
// Extract sizes
// ======================================================

function extractSizes(text) {
  if (!text) return "";

  const lines = text.split(/\r?\n/);
  const allSizes = [];

  for (const line of lines) {
    if (!/מידות?|מידה/i.test(line)) {
      continue;
    }

    // לוקחים רק את מה שאחרי המילה "מידה/מידות"
    const match = line.match(
      /(?:מידות?|מידה)\s*[:\-]?\s*(.*)$/i
    );

    if (!match) continue;

    let value = match[1];

    // מורידים טקסטים מילוליים נפוצים שמופיעים סביב המידות
    value = value
      .replace(/ניתן\s+לשנות\s+מידה.*$/i, "")
      .replace(/גמיש.*$/i, "")
      .trim();

    // משאירים רק:
    // מספרים, פסיקים, נקודות, מקפים, לוכסן ורווחים
    value = value.replace(/[^\d,\-\/.\s]/g, " ");

    // מנקים רווחים מיותרים
    value = value
      .replace(/\s+/g, " ")
      .trim();

    if (value) {
      allSizes.push(value);
    }
  }

  return allSizes.join(" | ");
}

// ======================================================
// Extract color
// ======================================================

function extractColor(subject, text) {
  const combined = `${subject || ""}\n${text || ""}`;

  const explicit = combined.match(
    /(?:צבע|בצבע)[ \t]*[:\-]?[ \t]*([א-תA-Za-z]+(?:[ \t]+[א-תA-Za-z]+)?)/i
  );

  return explicit ? explicit[1].trim() : "";
}

// ======================================================
// Extract price
// ======================================================

function extractPrice(text) {
  if (!text) return "";

  const lines =
    text.split(/\r?\n/);

  for (const line of lines) {
    if (!/מחיר|עלות/i.test(line)) {
      continue;
    }

    const match =
      line.match(
        /(?:מחיר|עלות)\s*[:\-]?\s*(.+)$/i
      );

    if (!match) continue;

    const value =
      match[1].trim();

    // מחיר חייב להיות מספר יחיד.
    // 200-380 למשל לא נכנס אוטומטית
    // כי אין לנו מחיר יחיד.
    const singlePrice =
      value.match(
        /^\s*(\d+(?:[.,]\d+)?)\s*(?:ש"ח|₪|שח)?\s*$/
      );

    if (singlePrice) {
      const numeric =
        Number(
          singlePrice[1]
            .replace(",", ".")
        );

      if (
        Number.isFinite(numeric) &&
        numeric >= 0 &&
        numeric <= 400
      ) {
        return String(numeric);
      }
    }

    return "";
  }

  return "";
}

// ======================================================
// Extract city
// ======================================================

function extractCity(text) {
  if (!text) return "";

  const lines = text.split(/\r?\n/);

  for (const line of lines) {
    const match = line.match(
      /^[ \t]*(?:עיר|מיקום|יישוב)[ \t]*[:\-]?[ \t]*([א-תA-Za-z][א-תA-Za-z \t'-]*)[ \t]*$/i
    );

    if (match) {
      return match[1].trim();
    }
  }

  return "";
}

// ======================================================
// Detect multiple dresses
// ======================================================

function detectMultipleDresses(subject, text) {
  const content = `${subject || ""}\n${text || ""}`;

    // זיהוי שמלה ראשונה ושמלה שנייה
  const numberedDressHeadings = content.match(
    /^\s*שמלה\s+(?:ראשונה|ראשון|שנייה|שניה|שני|1|2)\s*[:\-]/gim
  );

  if (numberedDressHeadings && numberedDressHeadings.length >= 2) {
    return true;
  }

  // "שמלות סט" נחשב פריט אחד.
  // אנחנו מנרמלים אותו כדי שלא ייספר כשתי שמלות.
  const normalized = content.replace(
    /שמלות\s+סט/gi,
    "שמלה"
  );

  // -----------------------------------------
  // 1. שתי כותרות מפורשות של שמלות
  // -----------------------------------------
  const explicitNames = normalized.match(
    /(?:שם\s+השמלה|שם\s+שמלה)\s*[:\-]/gi
  );

  if (explicitNames && explicitNames.length >= 2) {
    return true;
  }

  // -----------------------------------------
  // 2. סוגי פריטים נפרדים
  // -----------------------------------------
  //
  // דוגמה:
  // שמלות סט: ...
  // שמלה בודדת: ...
  //
  // שימי לב: אנחנו בודקים את הטקסט המקורי,
  // לפני הנרמול, כדי לזהות "שמלות סט".
  //

  const hasSet = /שמלות?\s+סט\s*[:\-]/i.test(content);

  const hasSingleDress =
  /שמלה\s+בודדת/i.test(content) ||
  /שמלה\s+נוספת/i.test(content) ||
  /שמלה\s+אחרת/i.test(content) ||
  /שמלה\s+שנייה/i.test(content);

  if (hasSet && hasSingleDress) {
    return true;
  }

  // -----------------------------------------
  // 3. מספר שמלות שמוגדרות במפורש
  // -----------------------------------------

  const explicitDressTypes = [
    /שמלה\s+בודדת\b/gi,
    /שמלה\s+נוספת\b/gi,
    /שמלה\s+אחרת\b/gi,
    /שמלה\s+שנייה\b/gi,
    /שמלה\s+ראשונה\b/gi,
  ];

  let explicitCount = 0;

  for (const pattern of explicitDressTypes) {
    const matches = content.match(pattern);
    if (matches) {
      explicitCount += matches.length;
    }
  }

  if (explicitCount >= 2) {
    return true;
  }

  // -----------------------------------------
  // 4. שתי קבוצות של פרטי שמלה
  // -----------------------------------------

  const sections = normalized.split(/\n\s*\n/);

  let dressSections = 0;

  for (const section of sections) {
    const hasName =
      /שם\s+(?:השמלה|שמלה)\s*[:\-]/i.test(section);

    const hasColor =
      /צבע\s*[:\-]/i.test(section);

    const hasPrice =
      /מחיר\s*[:\-]/i.test(section);

    const hasSize =
      /מידות?\s*[:\-]/i.test(section);

    const fields = [
      hasName,
      hasColor,
      hasPrice,
      hasSize,
    ].filter(Boolean).length;

    if (fields >= 2) {
      dressSections++;
    }
  }

  if (dressSections >= 2) {
    return true;
  }

  // -----------------------------------------
  // 5. ניסוח מפורש:
  // שמלה אחת ... שמלה נוספת
  // -----------------------------------------

  if (
    /שמלה\s+אחת[\s\S]{0,500}שמלה\s+(?:נוספת|אחרת|שנייה)/i.test(
      normalized
    )
  ) {
    return true;
  }

  return false;
}

// ======================================================
// Parse dress email
// ======================================================

function parseDressEmail({
  subject = "",
  text = "",
  from = "",
  attachments = [],
}) {
  const senderEmail = extractEmailAddress(from);
  const senderName = extractSenderName(from);

  const newText = extractNewMessageText(text);

  console.log("========================================");
  console.log("PARSE EMAIL");
  console.log("Subject:", subject);
  console.log("From:", from);
  console.log("Sender email:", senderEmail);
  console.log("New text:", newText);
  console.log("Attachments:", attachments);
  console.log("========================================");

  // ---------------------------------------------------------
  // 1. תכתובות המשך / הודעות תשלום
  // ---------------------------------------------------------


  if (
  !isDressRequestSubject(subject) &&
  isPaymentFollowup(subject, text)
) {
  return {
      type: "ignore",
      senderEmail,
      senderName,
      isDressSubmission: false,
      multipleDresses: false,
      dress: null,
      dresses: [],
      missingFields: [],
      attachmentValidation: null,
      attachments: attachments.map((file) => ({
        filename: file.filename,
        mimeType: file.mimeType,
        size: file.size,
      })),
    };
  }

  // ---------------------------------------------------------
  // 2. בקשה לקבלת קטלוג
  // ---------------------------------------------------------

  if (isCatalogRequest(subject, newText)) {
    return {
      type: "catalog_request",
      senderEmail,
      senderName,
      isDressSubmission: false,
      multipleDresses: false,
      dress: null,
      dresses: [],
      missingFields: [],
      attachmentValidation: null,
      attachments: attachments.map((file) => ({
        filename: file.filename,
        mimeType: file.mimeType,
        size: file.size,
      })),
    };
  }

  // ---------------------------------------------------------
  // 3. שאלה כללית לגבי פרסום
  // ---------------------------------------------------------

  if (isGeneralInquiry(subject, newText)) {
    return {
      type: "ignore",
      senderEmail,
      senderName,
      isDressSubmission: false,
      multipleDresses: false,
      dress: null,
      dresses: [],
      missingFields: [],
      attachmentValidation: null,
      attachments: attachments.map((file) => ({
        filename: file.filename,
        mimeType: file.mimeType,
        size: file.size,
      })),
    };
  }

  // ---------------------------------------------------------
  // 4. בדיקה האם מדובר בהגשת שמלה
  // ---------------------------------------------------------

  const isSubmission = isDressSubmission(
    subject,
    newText,
    attachments
  );

  if (!isSubmission) {
    return {
      type: "ignore",
      senderEmail,
      senderName,
      isDressSubmission: false,
      multipleDresses: false,
      dress: null,
      dresses: [],
      missingFields: [],
      attachmentValidation: null,
     attachments: attachments.map((file) => ({
        filename: file.filename,
        mimeType: file.mimeType,
        size: file.size,
     })),
    };
  }

  // ---------------------------------------------------------
  // 5. זיהוי מספר שמלות
  // ---------------------------------------------------------

  const multipleDresses = detectMultipleDresses(
    subject,
    newText
  );

  console.log("DEBUG multiple dresses:", multipleDresses);

  // ---------------------------------------------------------
  // 7. פונקציות עזר מקומיות
  // ---------------------------------------------------------

  function cleanSize(value) {
  if (!value) return "";

  return value
    .replace(/^\s*מידה\s*[:\-]?\s*/i, "")
    .replace(/^\s*מידות\s*[:\-]?\s*/i, "")
    .trim();
}

  function getImageAttachments() {
    return attachments.filter((file) =>
      /^(image\/jpeg|image\/jpg|image\/png|image\/webp)$/i.test(
        file.mimeType || ""
      )
    );
  }

  function getPaymentAttachments() {
    return attachments.filter(
      (file) => /^application\/pdf$/i.test(file.mimeType || "")
    );
  }

  const imageAttachments = getImageAttachments();
  const paymentAttachments = getPaymentAttachments();

  console.log("Image attachments:", imageAttachments);
  console.log("Payment attachments:", paymentAttachments);

  // ---------------------------------------------------------
  // 8. חילוץ שדות כלליים
  // ---------------------------------------------------------

  const commonPhone = extractPhone(newText);

  const commonCity = extractCity(
    `${subject}\n${newText}`
  );

  const commonColor = extractColor(
    `${subject}\n${newText}`
  );

  const commonSenderName = senderName;

  // ---------------------------------------------------------
  // 9. בניית שמלה
  // ---------------------------------------------------------

  function createParsedDress({
    name = "",
    color = "",
    size = "",
    price = "",
    phone = commonPhone,
    city = commonCity,
    image = null,
  } = {}) {
    return {
      name: name || "",
      color: color || "",
      size: cleanSize(size),
      price: price || "",
      senderName: commonSenderName || "",
      phone: phone || "",
      city: city || "",
      senderEmail: senderEmail || "",
      image: image
        ? {
            filename: image.filename || "",
            mimeType: image.mimeType || "",
            size: image.size || 0,
            attachmentId: image.attachmentId || image.id || null,
          }
        : null,
    };
  }

  // ---------------------------------------------------------
  // 10. אם יש מספר שמלות
  // ---------------------------------------------------------

  const dresses = [];

    const numberedSections = newText
    .split(/(?=^\s*שמלה\s+(?:ראשונה|ראשון|שנייה|שניה|שני|1|2)\s*[:\-])/gim)
    .filter((section) =>
      /^\s*שמלה\s+(?:ראשונה|ראשון|שנייה|שניה|שני|1|2)\s*[:\-]/im.test(section)
    );

  if (numberedSections.length >= 2) {
    numberedSections.forEach((section, index) => {
      dresses.push(
        createParsedDress({
          name: extractField(section, ["שם השמלה", "שם שמלה"]),
          color: extractColor("", section),
          size: extractSizes(section),
          price: extractPrice(section),
          phone: extractPhone(section) || commonPhone,
          city: extractCity(section) || commonCity,
          image: imageAttachments[index] || null,
        })
      );
    });
  }

  if (multipleDresses && dresses.length === 0) {
    const normalizedText = newText.replace(
      /שמלות\s+סט/gi,
      "שמלות סט"
    );

    // ---------------------------------------------
    // שמלות סט
    // ---------------------------------------------

    const setMatch = normalizedText.match(
      /שמלות\s+סט\s*[:\-]\s*([^\n\r]+)/i
    );

    if (setMatch) {
      const setValue = setMatch[1].trim();

      const setSize = cleanSize(setValue);

      // שם/צבע/מחיר יכולים להיות כלליים אם לא נכתבו בנפרד
      const setName =
        extractField(
          newText,
          ["שם השמלה", "שם שמלה"]
        ) || "";

      const setColor =
        extractColor(
          `${subject}\n${newText}`
        ) || "";

      const setPrice =
        extractPrice(newText) || "";

      dresses.push(
        createParsedDress({
          name: setName,
          color: setColor,
          size: setSize,
          price: setPrice,
          image: imageAttachments[0] || null,
        })
      );
    }

    // ---------------------------------------------
    // שמלה בודדת
    // ---------------------------------------------

    const singleMatch = normalizedText.match(
      /שמלה\s+בודדת(?:\s*\([^)]*\))?\s*[:\-]\s*([^\n\r]+)/i
    );

    if (singleMatch) {
      const singleValue = singleMatch[1].trim();

      const singleSize = cleanSize(singleValue);

      const singleName =
        extractField(
          newText,
          ["שם השמלה", "שם שמלה"]
        ) || "";

      const singleColor =
        extractColor(
          `${subject}\n${newText}`
        ) || "";

      const singlePrice =
        extractPrice(newText) || "";

      dresses.push(
        createParsedDress({
          name: singleName,
          color: singleColor,
          size: singleSize,
          price: singlePrice,
          image: imageAttachments[1] || null,
        })
      );
    }

    // -------------------------------------------------
    // fallback:
    // אם זוהו כמה שמלות אבל לא הצלחנו לפצל אותן
    // -------------------------------------------------

    if (dresses.length === 0) {
      dresses.push(
        createParsedDress({
          name: extractField(
            newText,
            ["שם השמלה", "שם שמלה"]
          ),
          color: commonColor,
          size: extractSizes(newText),
          price: extractPrice(newText),
          image: imageAttachments[0] || null,
        })
      );
    }
  }

  // ---------------------------------------------------------
  // 11. שמלה אחת
  // ---------------------------------------------------------

  else if (dresses.length === 0) {
    const dressName = extractField(
      newText,
      ["שם השמלה", "שם שמלה"]
    );

    const dressColor = extractColor(
      `${subject}\n${newText}`
    );

    const dressSize = extractSizes(newText);

    const dressPrice = extractPrice(newText);

    dresses.push(
      createParsedDress({
        name: dressName,
        color: dressColor,
        size: dressSize,
        price: dressPrice,
        phone: commonPhone,
        city: commonCity,
        image: imageAttachments[0] || null,
      })
    );
  }

  // ---------------------------------------------------------
  // 12. אם משום מה לא נוצרה שמלה
  // ---------------------------------------------------------

  if (dresses.length === 0) {
    dresses.push(
      createParsedDress({
        name: "",
        color: commonColor,
        size: extractSizes(newText),
        price: extractPrice(newText),
        phone: commonPhone,
        city: commonCity,
        image: imageAttachments[0] || null,
      })
    );
  }

  const attachmentValidation = validateAttachments(
    attachments,
    dresses.length
  );

    console.log(
        "Attachment validation:",
        attachmentValidation
    );

  // ---------------------------------------------------------
  // 13. בדיקת שדות חסרים לכל שמלה
  // ---------------------------------------------------------

  const dressesWithMissingFields = dresses.map(
    (dress, index) => {
      const missing = [];

      if (!dress.name) {
        missing.push("שם השמלה");
      }

      if (!dress.color) {
        missing.push("צבע");
      }

      if (!dress.size) {
        missing.push("מידה");
      }

      if (!dress.price) {
        missing.push("מחיר");
      }

      if (!dress.phone) {
        missing.push("טלפון");
      }

      if (!dress.city) {
        missing.push("עיר");
      }

      if (!dress.image) {
        missing.push("תמונה");
      }

      return {
        ...dress,
        missingFields: missing,
        dressIndex: index + 1,
      };
    }
  );

  // ---------------------------------------------------------
  // 14. רשימת כל השדות החסרים
  // ---------------------------------------------------------

  const missingFields = [];

  dressesWithMissingFields.forEach(
    (dress, index) => {
      if (dress.missingFields.length > 0) {
        missingFields.push({
          dressIndex: index + 1,
          fields: dress.missingFields,
        });
      }
    }
  );

  // ---------------------------------------------------------
  // 15. האם המייל מוכן לעיבוד
  // ---------------------------------------------------------

  const hasMissingFields =
    missingFields.length > 0;

  const attachmentsValid =
    attachmentValidation.valid;

  const readyForSubmission =
    !hasMissingFields &&
    attachmentsValid;

  // ---------------------------------------------------------
  // 16. מידע מצומצם על הקבצים
  // ---------------------------------------------------------

  const attachmentInfo = attachments.map(
    (file) => ({
      filename: file.filename,
      mimeType: file.mimeType,
      size: file.size,
      attachmentId:
        file.attachmentId ||
        file.id ||
        null,
    })
  );

  // ---------------------------------------------------------
  // 17. תוצאה סופית
  // ---------------------------------------------------------

  const result = {
    type: "dress_submission",

    senderEmail,
    senderName,

    isDressSubmission: true,

    multipleDresses,

    readyForSubmission,

    dress: dressesWithMissingFields[0] || null,

    dresses: dressesWithMissingFields,

    missingFields,

    attachmentValidation,

    attachments: attachmentInfo,
  };

  console.log(
    "FINAL PARSE RESULT:",
    JSON.stringify(result, null, 2)
  );

  return result;
}

// ======================================================
// Send email
// ======================================================


async function sendEmail({
  to,
  subject,
  text,
  html,
  attachments = [],
}) {
  if (process.env.DRY_RUN === "true") {
    console.log("[DRY_RUN] Email was NOT sent:", {
      to,
      subject,
      text,
      html,
      attachments: attachments.map((a) => a.filename),
    });

    return {
      id: `DRY_RUN_${Date.now()}`,
      dryRun: true,
    };
  }

  const gmail = await getGmailClient();

  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    throw new Error("כתובת הנמען אינה תקינה");
  }

  const boundary = `boundary_${Date.now()}`;

  // Encode Hebrew subject according to RFC 2047
  const encodedSubject =
    `=?UTF-8?B?${Buffer.from(subject || "", "utf8").toString("base64")}?=`;

  const lines = [
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
  ];

  const validAttachments = attachments.filter(
    (attachment) =>
      attachment.path && fs.existsSync(attachment.path)
  );

  if (validAttachments.length > 0) {
    lines.push(
      `Content-Type: multipart/mixed; boundary="${boundary}"`
    );
    lines.push("");

    lines.push(`--${boundary}`);
  }

  const body = html || text || "";
  const bodyType = html ? "text/html" : "text/plain";

  if (validAttachments.length > 0) {
    lines.push(
      `Content-Type: ${bodyType}; charset=UTF-8`
    );
    lines.push("Content-Transfer-Encoding: base64");
    lines.push("");
  } else {
    lines.push(
      `Content-Type: ${bodyType}; charset=UTF-8`
    );
    lines.push("Content-Transfer-Encoding: base64");
    lines.push("");
  }

  const encodedBody = Buffer.from(body, "utf8").toString("base64");

  for (let i = 0; i < encodedBody.length; i += 76) {
    lines.push(encodedBody.substring(i, i + 76));
  }

  lines.push("");

  for (const attachment of validAttachments) {
    const fileBuffer = fs.readFileSync(attachment.path);
    const base64 = fileBuffer.toString("base64");

    const filename =
      attachment.filename || path.basename(attachment.path);

    const encodedFilename = encodeURIComponent(filename).replace(
      /['()*]/g,
      (char) =>
        `%${char.charCodeAt(0).toString(16).toUpperCase()}`
    );

    const mimeType =
      attachment.mimeType || "application/octet-stream";

    lines.push(`--${boundary}`);
    lines.push(`Content-Type: ${mimeType}`);
    lines.push("Content-Transfer-Encoding: base64");
    lines.push(
      `Content-Disposition: attachment; filename*=UTF-8''${encodedFilename}`
    );
    lines.push("");

    for (let i = 0; i < base64.length; i += 76) {
      lines.push(base64.substring(i, i + 76));
    }

    lines.push("");
  }

  if (validAttachments.length > 0) {
    lines.push(`--${boundary}--`);
  }

  const rawMessage = lines.join("\r\n");

  const encodedMessage = Buffer.from(rawMessage, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const response = await gmail.users.messages.send({
    userId: "me",
    requestBody: {
      raw: encodedMessage,
    },
  });

  console.log("Gmail accepted message:", response.data.id);

  return response.data;
}

// ======================================================
// Send automatic instructions email
// ======================================================


function buildAutomaticInstructionsEmail(
  missingFields = [],
  attachmentErrors = []
) {
  const subject = "הוראות לקבלת קטלוג ולהוספת שמלה";

  const text = `
שלום,

כדי שהמערכת תוכל לטפל בבקשתך, יש לשלוח מייל עם הנושא המתאים:

לקבלת קטלוג:
יש לכתוב בנושא המייל: קבלת קטלוג

להוספת שמלה לקטלוג:
יש לכתוב בנושא המייל: הוספת שמלה לקטלוג

לצורך הוספת השמלה נדרש להעביר 7 ש"ח ולצרף למייל אישור העברה / אסמכתא על התשלום.

פרטי העברה:
בנק: לאומי
סניף: 621
מספר חשבון: 2928781
ע"ש: שולמן

בהודעה להוספת שמלה יש להקפיד על הכללים הבאים:

- כל מייל מיועד לשמלה אחת בלבד.
- יש לשלוח מייל נפרד עבור כל שמלה.
- יש לצרף תמונה אחת בדיוק של השמלה.
- יש לצרף אישור תשלום אחד בלבד, בפורמט PDF.
- יש לכלול את כל הפרטים הנדרשים ברשימה שלהלן.

הפרטים שיש לצרף:
- שם
- צבע
- מידה
- מחיר
- מספר טלפון
- עיר
- תמונה של השמלה
- אימייל (אופציונלי)
- תיאור (אופציונלי)
- פרטים נוספים (אופציונלי)
- אישור העברה / אסמכתא על התשלום

ליצירת קשר עם המערכת:
יש לכתוב בנושא המייל: יצירת קשר

תודה!
מערכת קטלוג השמלות
`;

    const missingDetails = [];

  if (Array.isArray(missingFields)) {
    for (const item of missingFields) {
      // מצב שבו השדה החסר מגיע כמחרוזת
      if (typeof item === "string" && item.trim()) {
        missingDetails.push(item.trim());
      }

      // מצב שבו השדות מגיעים בתוך אובייקט
      else if (
        item &&
        typeof item === "object" &&
        Array.isArray(item.fields) &&
        item.fields.length > 0
      ) {
        const dressLabel = item.dressIndex
          ? `שמלה ${item.dressIndex}: `
          : "";

        missingDetails.push(
          `${dressLabel}${item.fields.join(", ")}`
        );
      }
    }
  }

    if (Array.isArray(attachmentErrors)) {
    for (const error of attachmentErrors) {
      if (typeof error === "string" && error.trim()) {
        missingDetails.push(`קבצים מצורפים: ${error.trim()}`);
      }
    }
  }
  
  const missingDetailsText =
    missingDetails.length > 0
      ? "\n\nפרטים חסרים שיש להשלים:\n" +
        missingDetails.join("\n") +
        "\n\nנא להשיב למייל זה עם הפרטים החסרים."
      : "";

  return {
    subject,
    text: text + missingDetailsText,
  };
}

async function sendAutomaticInstructionsEmail(
  to,
  missingFields = [],
  attachmentErrors = [],
  sendFn = sendEmail
) {
  const email = buildAutomaticInstructionsEmail(
    missingFields,
    attachmentErrors
  );

  const result = await sendFn({
    to,
    subject: email.subject,
    text: email.text,
  });

  if (result?.dryRun === true) {
    throw new Error(
      "DRY_RUN פעיל — הודעת התיקון לא נשלחה בפועל"
    );
  }

  return result;
}

function validateAttachments(attachments, numberOfDresses = 1) {
  const files = Array.isArray(attachments) ? attachments : [];

  const result = {
    valid: false,
    images: [],
    paymentProof: null,
    errors: [],
  };

  // לפחות שמלה אחת
  const expectedImages = Math.max(1, numberOfDresses);

  // מספר הקבצים הכולל:
  // תמונה לכל שמלה + PDF אחד לתשלום
  const expectedTotalFiles = expectedImages + 1;

  // ---------------------------------------------------------
  // בדיקת מספר קבצים כולל
  // ---------------------------------------------------------

  if (files.length !== expectedTotalFiles) {
    result.errors.push(
      `עבור ${numberOfDresses} ${
        numberOfDresses === 1 ? "שמלה" : "שמלות"
      } יש לשלוח בדיוק ${expectedImages} ${
        expectedImages === 1 ? "תמונה" : "תמונות"
      } ואסמכתא אחת לתשלום בפורמט PDF.`
    );

    // ממשיכים לבדוק גם את סוגי הקבצים,
    // כדי שנוכל להציג את כל השגיאות.
  }

  // ---------------------------------------------------------
  // זיהוי תמונות
  // ---------------------------------------------------------

  const imageFiles = files.filter((file) =>
    /^(image\/jpeg|image\/jpg|image\/png|image\/webp)$/i.test(
      file.mimeType || ""
    )
  );

  // ---------------------------------------------------------
  // זיהוי PDF
  // ---------------------------------------------------------

  const pdfFiles = files.filter(
    (file) =>
      /^application\/pdf$/i.test(file.mimeType || "")
  );

  // ---------------------------------------------------------
  // בדיקת מספר התמונות
  // ---------------------------------------------------------

  if (imageFiles.length !== expectedImages) {
    result.errors.push(
      `יש לשלוח ${expectedImages} ${
        expectedImages === 1 ? "תמונה" : "תמונות"
      } של השמלה${
        expectedImages === 1 ? "" : "ות"
      }.`
    );
  }

  // ---------------------------------------------------------
  // בדיקת PDF תשלום
  // ---------------------------------------------------------

  if (pdfFiles.length !== 1) {
    result.errors.push(
      "יש לשלוח אסמכתא אחת בלבד לתשלום, בפורמט PDF."
    );
  }

  // ---------------------------------------------------------
  // אם הכול תקין
  // ---------------------------------------------------------

  if (
    files.length === expectedTotalFiles &&
    imageFiles.length === expectedImages &&
    pdfFiles.length === 1
  ) {
    result.valid = true;
    result.images = imageFiles;
    result.paymentProof = pdfFiles[0];
  } else {
    // גם במקרה לא תקין נשמור את מה שכן זוהה,
    // כדי שיהיה אפשר להשתמש בזה בהמשך.
    result.images = imageFiles;
    result.paymentProof =
      pdfFiles.length === 1
        ? pdfFiles[0]
        : null;
  }

  return result;
}

async function testParseOneEmail(messageId) {
  const message = await getMessage(messageId);

  const from = getHeader(message, "From") || "";
  const subject = getHeader(message, "Subject") || "";
  const text = extractMessageText(message) || "";
  const attachments = findAttachments(message);

  const result = parseDressEmail({
    from,
    subject,
    text,
    attachments
  });

  return {
    type: result.type,
    multipleDresses: result.multipleDresses,
    readyForSubmission: result.readyForSubmission,
    dresses: result.dresses,
    missingFields: result.missingFields,
    attachmentValidation: result.attachmentValidation
  };
}

// ======================================================
// Exports
// ======================================================

module.exports = {
  getAuthenticatedClient,
  getGmailClient,
  getUnreadMessages,
  getMessage,
  markAsRead,
  getHeader,
  extractMessageText,
  findAttachments,
  downloadAttachment,
  sendEmail,

  extractEmailAddress,
  extractSenderName,
  isCatalogRequest,
  isDressSubmission,
  isCatalogSubject,
  isDressRequestSubject,
  sendAutomaticInstructionsEmail,
  buildAutomaticInstructionsEmail,
  parseDressEmail,
  validateAttachments,
  testParseOneEmail,
};