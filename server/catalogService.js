const fs = require("fs");
const path = require("path");
const puppeteer = require("puppeteer");

// ======================================================
// Helpers
// ======================================================

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function getImageMimeType(filePath) {
  const extension = path.extname(filePath).toLowerCase();

  switch (extension) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";

    case ".png":
      return "image/png";

    case ".webp":
      return "image/webp";

    case ".gif":
      return "image/gif";

    default:
      return null;
  }
}

function imageToDataUri(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return null;
  }

  const mimeType = getImageMimeType(filePath);

  if (!mimeType) {
    return null;
  }

  const imageBuffer = fs.readFileSync(filePath);

  return `data:${mimeType};base64,${imageBuffer.toString("base64")}`;
}

// ======================================================
// Generate catalog PDF
// ======================================================

async function generateCatalogPdf(
  dresses,
  outputPath,
  uploadsDir
) {
  let browser;

  try {
    console.log("=================================");
    console.log("Generating catalog PDF...");
    console.log("Dresses:", dresses.length);
    console.log("Output:", outputPath);

    // --------------------------------------------------
    // Prepare dresses HTML
    // --------------------------------------------------

    const dressCards = dresses
      .map((dress, index) => {
        let imagePath = null;

        // imageUrl is normally something like:
        // /uploads/filename.jpg
        // or
        // /uploads/email/filename.jpg

        if (dress.imageUrl) {
          const normalizedUrl = dress.imageUrl
            .replace(/^\/+/, "")
            .replace(/\//g, path.sep);

          imagePath = path.join(
            uploadsDir,
            normalizedUrl.replace(
              new RegExp(
                `^uploads${path.sep}`,
                "i"
              ),
              ""
            )
          );
        }

        // Fallback:
        // if the constructed path does not exist,
        // try taking everything after /uploads/
        if (
          (!imagePath ||
            !fs.existsSync(imagePath)) &&
          dress.imageUrl
        ) {
          const uploadsIndex =
            dress.imageUrl.indexOf(
              "/uploads/"
            );

          if (uploadsIndex !== -1) {
            const relativePath =
              dress.imageUrl.substring(
                uploadsIndex + "/uploads/".length
              );

            imagePath = path.join(
              uploadsDir,
              relativePath
            );
          }
        }

        const imageData =
          imageToDataUri(imagePath);

        const name =
          dress.name || "ללא שם";

        const color =
          dress.color || "";

        const size =
          dress.size || "";

        const price =
          dress.price !== undefined &&
          dress.price !== null &&
          dress.price !== ""
            ? `${dress.price} ₪`
            : "";

        const city =
          dress.city || "";

        const description =
          dress.description || "";

        const additionalDetails =
          dress.additionalDetails || "";

        return `
          <article class="dress-card">
            <div class="image-container">
              ${
                imageData
                  ? `
                    <img
                      src="${imageData}"
                      alt="${escapeHtml(name)}"
                    />
                  `
                  : `
                    <div class="no-image">
                      אין תמונה
                    </div>
                  `
              }
            </div>

            <div class="dress-info">
              <h2>${escapeHtml(name)}</h2>

              ${
                color
                  ? `
                    <div class="detail">
                      <strong>צבע:</strong>
                      ${escapeHtml(color)}
                    </div>
                  `
                  : ""
              }

              ${
                size
                  ? `
                    <div class="detail">
                      <strong>מידה:</strong>
                      ${escapeHtml(size)}
                    </div>
                  `
                  : ""
              }

              ${
                price
                  ? `
                    <div class="detail price">
                      <strong>מחיר:</strong>
                      ${escapeHtml(price)}
                    </div>
                  `
                  : ""
              }

              ${
                city
                  ? `
                    <div class="detail">
                      <strong>עיר:</strong>
                      ${escapeHtml(city)}
                    </div>
                  `
                  : ""
              }

              ${
                description
                  ? `
                    <div class="description">
                      ${escapeHtml(description)}
                    </div>
                  `
                  : ""
              }

              ${
                additionalDetails
                  ? `
                    <div class="additional-details">
                      <strong>פרטים נוספים:</strong>
                      ${escapeHtml(
                        additionalDetails
                      )}
                    </div>
                  `
                  : ""
              }
            </div>
          </article>
        `;
      })
      .join("\n");

    // --------------------------------------------------
    // Full HTML document
    // --------------------------------------------------

    const html = `
      <!DOCTYPE html>
      <html
        lang="he"
        dir="rtl"
      >
        <head>
          <meta charset="UTF-8" />

          <style>
            * {
              box-sizing: border-box;
            }

            html,
            body {
              margin: 0;
              padding: 0;
            }

            body {
              direction: rtl;
              font-family:
                Arial,
                "Segoe UI",
                sans-serif;
              color: #333;
              background: #fff;
            }

            .page {
              width: 100%;
            }

            .header {
              text-align: center;
              margin-bottom: 30px;
              padding-bottom: 20px;
              border-bottom: 2px solid #ddd;
            }

            .header h1 {
              margin: 0 0 10px 0;
              font-size: 30px;
            }

            .header p {
              margin: 0;
              font-size: 15px;
              color: #666;
            }

            .catalog-grid {
              display: grid;
              grid-template-columns:
                repeat(2, 1fr);
              gap: 22px;
            }

            .dress-card {
              border: 1px solid #ddd;
              border-radius: 10px;
              overflow: hidden;
              background: #fff;

              break-inside: avoid;
              page-break-inside: avoid;
            }

            .image-container {
              width: 100%;
              height: 300px;

              display: flex;
              align-items: center;
              justify-content: center;

              background: #f7f7f7;
              overflow: hidden;
            }

            .image-container img {
              width: 100%;
              height: 100%;
              object-fit: contain;
            }

            .no-image {
              color: #999;
              font-size: 16px;
            }

            .dress-info {
              padding: 15px;
            }

            .dress-info h2 {
              margin:
                0 0 12px 0;

              font-size: 20px;
              text-align: center;
            }

            .detail {
              font-size: 14px;
              margin-bottom: 6px;
              line-height: 1.4;
            }

            .price {
              font-size: 16px;
              margin-top: 8px;
            }

            .description {
              margin-top: 12px;
              padding-top: 10px;

              border-top: 1px solid #eee;

              font-size: 13px;
              line-height: 1.5;
            }

            .additional-details {
              margin-top: 10px;
              font-size: 13px;
              line-height: 1.5;
            }

            .empty {
              text-align: center;
              padding: 50px 20px;
              color: #666;
              font-size: 18px;
            }

            @media print {
              .dress-card {
                break-inside: avoid;
                page-break-inside: avoid;
              }
            }
          </style>
        </head>

        <body>
          <div class="page">

            <header class="header">
              <h1>קטלוג השמלות</h1>

              <p>
                קטלוג השמלות שלנו
              </p>
            </header>

            ${
              dresses.length > 0
                ? `
                  <main class="catalog-grid">
                    ${dressCards}
                  </main>
                `
                : `
                  <div class="empty">
                    כרגע אין שמלות מאושרות בקטלוג.
                  </div>
                `
            }

          </div>
        </body>
      </html>
    `;

    // --------------------------------------------------
    // Launch browser
    // --------------------------------------------------

    browser = await puppeteer.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
      ],
    });

    const page = await browser.newPage();

    await page.setViewport({
      width: 1200,
      height: 1600,
      deviceScaleFactor: 1,
    });

    await page.evaluate(async () => {
      await document.fonts.ready;
    });

    // --------------------------------------------------
    // Generate PDF
    // --------------------------------------------------

    await page.pdf({
      path: outputPath,
      format: "A4",
      printBackground: true,

      margin: {
        top: "18mm",
        right: "15mm",
        bottom: "18mm",
        left: "15mm",
      },

      displayHeaderFooter: false,
    });

    console.log(
      "Catalog PDF generated successfully."
    );

    return outputPath;
  } catch (error) {
    console.error(
      "Error generating catalog PDF:",
      error
    );

    throw error;
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

module.exports = {
  generateCatalogPdf,
};