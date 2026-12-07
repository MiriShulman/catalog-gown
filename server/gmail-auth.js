const fs = require("fs");
const path = require("path");
const http = require("http");
const { google } = require("googleapis");

const CREDENTIALS_PATH = path.join(
  __dirname,
  "credentials.json"
);

const TOKEN_PATH = path.join(
  __dirname,
  "token.json"
);

const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
];

async function authorize() {
  const credentials = JSON.parse(
    fs.readFileSync(CREDENTIALS_PATH, "utf8")
  );

  const { client_secret, client_id } =
    credentials.installed;

  // נפתח שרת מקומי על פורט אקראי שפנוי במחשב
  const server = http.createServer();

  server.listen(0, "127.0.0.1", async () => {
    const address = server.address();

    const port = address.port;

    const redirectUri =
      `http://127.0.0.1:${port}`;

    const oauth2Client =
      new google.auth.OAuth2(
        client_id,
        client_secret,
        redirectUri
      );

    // אם כבר קיים token.json
    if (fs.existsSync(TOKEN_PATH)) {
      const token = JSON.parse(
        fs.readFileSync(
          TOKEN_PATH,
          "utf8"
        )
      );

      oauth2Client.setCredentials(
        token
      );

      console.log(
        "\nGmail authorization already exists."
      );

      server.close();

      return;
    }

    const authUrl =
      oauth2Client.generateAuthUrl({
        access_type: "offline",
        scope: SCOPES,
        prompt: "consent",
      });

    console.log(
      "\n======================================"
    );

    console.log(
      "Gmail OAuth"
    );

    console.log(
      "======================================"
    );

    console.log(
      "\nפתחי בדפדפן את הכתובת הבאה:\n"
    );

    console.log(authUrl);

    console.log(
      `\nממתין ל-Google על:\n${redirectUri}`
    );

    console.log(
      "\nלאחר האישור Google יחזיר אותך אוטומטית."
    );

    console.log(
      "======================================\n"
    );
  });

  server.on(
    "request",
    async (req, res) => {
      try {
        if (
          !req.url ||
          !req.url.startsWith("/")
        ) {
          return;
        }

        const url = new URL(
          req.url,
          "http://127.0.0.1"
        );

        const code =
          url.searchParams.get("code");

        const error =
          url.searchParams.get("error");

        if (error) {
          res.writeHead(400, {
            "Content-Type":
              "text/html; charset=utf-8",
          });

          res.end(`
            <html dir="rtl">
              <body>
                <h2>האימות נכשל ❌</h2>
                <p>${error}</p>
              </body>
            </html>
          `);

          console.error(
            "\nGoogle OAuth error:",
            error
          );

          server.close();

          return;
        }

        if (!code) {
          res.writeHead(400, {
            "Content-Type":
              "text/html; charset=utf-8",
          });

          res.end(`
            <html dir="rtl">
              <body>
                <h2>לא התקבל קוד אימות</h2>
              </body>
            </html>
          `);

          return;
        }

        const address =
          server.address();

        const port =
          address.port;

        const redirectUri =
          `http://127.0.0.1:${port}`;

        const credentials =
          JSON.parse(
            fs.readFileSync(
              CREDENTIALS_PATH,
              "utf8"
            )
          );

        const {
          client_secret,
          client_id,
        } = credentials.installed;

        const oauth2Client =
          new google.auth.OAuth2(
            client_id,
            client_secret,
            redirectUri
          );

        const { tokens } =
          await oauth2Client.getToken(
            code
          );

        oauth2Client.setCredentials(
          tokens
        );

        fs.writeFileSync(
          TOKEN_PATH,
          JSON.stringify(
            tokens,
            null,
            2
          )
        );

        res.writeHead(200, {
          "Content-Type":
            "text/html; charset=utf-8",
        });

        res.end(`
          <!DOCTYPE html>
          <html dir="rtl">
            <head>
              <meta charset="UTF-8">
              <title>Gmail מחובר</title>
            </head>

            <body>
              <h2>החיבור ל-Gmail הצליח! ✅</h2>

              <p>
                אפשר לסגור את החלון
                ולחזור לטרמינל.
              </p>
            </body>
          </html>
        `);

        console.log(
          "\n======================================"
        );

        console.log(
          "Gmail authorization successful! ✅"
        );

        console.log(
          "token.json נוצר בהצלחה."
        );

        console.log(
          "======================================\n"
        );

        server.close();
      } catch (error) {
        console.error(
          "\nGmail authorization failed:"
        );

        console.error(error);

        try {
          res.writeHead(500, {
            "Content-Type":
              "text/html; charset=utf-8",
          });

          res.end(`
            <html dir="rtl">
              <body>
                <h2>אירעה שגיאה באימות</h2>
                <p>בדקי את הטרמינל.</p>
              </body>
            </html>
          `);
        } catch {}

        server.close();
      }
    }
  );
}

authorize().catch((error) => {
  console.error(
    "\nGmail authorization failed:"
  );

  console.error(error);
});