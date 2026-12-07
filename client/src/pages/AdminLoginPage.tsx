import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";

const API_URL = "http://localhost:5000";

function AdminLoginPage() {
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const navigate = useNavigate();

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setErrorMessage("");
    setIsLoading(true);

    try {
      const response = await fetch(
        `${API_URL}/api/admin/login`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            password,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "אירעה שגיאה בהתחברות"
        );
      }

      sessionStorage.setItem(
        "adminToken",
        data.token
      );

      console.log("LOGIN SUCCESS");
      console.log("Token from server:", data.token);
      console.log(
        "Token in sessionStorage:",
        sessionStorage.getItem("adminToken")
      );

      navigate("/admin");
    } catch (error) {
      console.error("Admin login error:", error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "אירעה שגיאה בהתחברות"
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="contact-page" dir="rtl">
      <section className="contact-header">
        <p className="eyebrow">אזור מנהל</p>

        <h1>כניסה לניהול</h1>

        <p>
          הזיני את הסיסמה כדי להיכנס לאזור ניהול האתר.
        </p>
      </section>

      <form
        className="contact-form"
        onSubmit={handleSubmit}
      >
        <label>
          סיסמת מנהל

          <input
            type="password"
            value={password}
            onChange={(event) =>
              setPassword(event.target.value)
            }
            placeholder="הזיני סיסמה"
            required
            autoFocus
            disabled={isLoading}
          />
        </label>

        {errorMessage && (
          <div className="error-message">
            {errorMessage}
          </div>
        )}

        <div
          style={{
            textAlign: "center",
            marginTop: "25px",
          }}
        >
          <button
            type="submit"
            className="primary-button"
            disabled={isLoading}
          >
            {isLoading
              ? "מתחברת..."
              : "כניסה לניהול"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default AdminLoginPage;