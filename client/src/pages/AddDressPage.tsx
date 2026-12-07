import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

type DressForm = {
  name: string;
  color: string;
  size: string;
  price: string;
  uploaderName: string;
  phone: string;
  city: string;
  email: string;
  description: string;
  additionalDetails: string;
  image: File | null;
  paymentProof: File | null;
};

function AddDressPage() {
  const [form, setForm] = useState<DressForm>({
    name: "",
    color: "",
    size: "",
    price: "",
    uploaderName: "",
    phone: "",
    city: "",
    email: "",
    description: "",
    additionalDetails: "",
    image: null,
    paymentProof: null,
  });

  const [preview, setPreview] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [showBankDetails, setShowBankDetails] =
    useState(false);

  const [successMessage, setSuccessMessage] =
    useState("");

  const [errorMessage, setErrorMessage] =
    useState("");

  const handleChange = (
    event: ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement
    >
  ) => {
    const { name, value } = event.target;

    setForm((current) => ({
      ...current,
      [name]: value,
    }));
  };

  const handleImageChange = (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    setForm((current) => ({
      ...current,
      image: file,
    }));

    setPreview(URL.createObjectURL(file));
  };

  const handlePaymentProofChange = (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ];

    if (!allowedTypes.includes(file.type)) {
      setErrorMessage(
        "אסמכתא לתשלום חייבת להיות תמונה או קובץ PDF"
      );
      event.target.value = "";
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setErrorMessage(
        "גודל האסמכתא לא יכול להיות גדול מ־10MB"
      );
      event.target.value = "";
      return;
    }

    setErrorMessage("");

    setForm((current) => ({
      ...current,
      paymentProof: file,
    }));
  };

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setSuccessMessage("");
    setErrorMessage("");

    if (Number(form.price) > 400) {
      setErrorMessage(
        "המחיר יכול להיות עד 400 ₪"
      );
      return;
    }

    if (!form.image) {
      setErrorMessage(
        "יש להעלות תמונה של השמלה"
      );
      return;
    }

    if (!form.paymentProof) {
      setErrorMessage(
        "יש להעלות אסמכתא לתשלום"
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const formData = new FormData();

      formData.append(
        "name",
        form.name
      );

      formData.append(
        "color",
        form.color
      );

      formData.append(
        "size",
        form.size
      );

      formData.append(
        "price",
        form.price
      );

      formData.append(
        "uploaderName",
        form.uploaderName
      );

      formData.append(
        "phone",
        form.phone
      );

      formData.append(
        "city",
        form.city
      );

      formData.append(
        "email",
        form.email
      );

      formData.append(
        "description",
        form.description
      );

      formData.append(
        "additionalDetails",
        form.additionalDetails
      );

      formData.append(
        "image",
        form.image
      );

      formData.append(
        "paymentProof",
        form.paymentProof
      );

      const response = await fetch(
        "http://localhost:5000/api/dresses",
        {
          method: "POST",
          body: formData,
        }
      );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data.message ||
            "אירעה שגיאה בשליחת הטופס"
        );
      }

      setSuccessMessage(
        "הפרטים והאסמכתא נשלחו בהצלחה. הבקשה ממתינה לבדיקה ואישור."
      );

      setForm({
        name: "",
        color: "",
        size: "",
        price: "",
        uploaderName: "",
        phone: "",
        city: "",
        email: "",
        description: "",
        additionalDetails: "",
        image: null,
        paymentProof: null,
      });

      setPreview(null);
      setShowBankDetails(false);
    } catch (error) {
      console.error(error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "אירעה שגיאה בשליחת הטופס"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main
      className="add-dress-page"
      dir="rtl"
    >
      <section className="form-header">
        <p className="eyebrow">
          הוספת שמלה
        </p>

        <h1>
          הכניסי את השמלה שלך לקטלוג
        </h1>

        <p>
          מלאי את הפרטים, העלי תמונה,
          בצעי את התשלום וצרפי אסמכתא.
        </p>
      </section>

      <form
        className="dress-form"
        onSubmit={handleSubmit}
      >
        <div className="form-section">
          <h2>פרטי השמלה</h2>

          <div className="form-grid">
            <label>
              שם השמלה *

              <input
                type="text"
                name="name"
                value={form.name}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              צבע *

              <input
                type="text"
                name="color"
                value={form.color}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              מידה *

              <input
                type="text"
                name="size"
                value={form.size}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              מחיר (₪) *

              <input
                type="number"
                name="price"
                value={form.price}
                onChange={handleChange}
                min="0"
                max="400"
                required
              />

              <small>
                מחיר מקסימלי: 400 ₪
              </small>
            </label>
          </div>
        </div>

        <div className="form-section">
          <h2>
            פרטי המשכיר/ה
          </h2>

          <p className="form-section-description">
            הפרטים שיוזנו כאן יוצגו לצד
            השמלה בקטלוג, כדי לאפשר
            למעוניינים ליצור קשר.
          </p>

          <div className="form-grid">
            <label>
              שם המשכיר/ה *

              <input
                type="text"
                name="uploaderName"
                value={
                  form.uploaderName
                }
                onChange={handleChange}
                required
              />
            </label>

            <label>
              מספר טלפון *

              <input
                type="tel"
                name="phone"
                value={form.phone}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              עיר מגורים *

              <input
                type="text"
                name="city"
                value={form.city}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              אימייל

              <input
                type="email"
                name="email"
                value={form.email}
                onChange={handleChange}
              />

              <small>
                אם יוזן אימייל, תישלח אליו
                הודעה לאחר שהשמלה תאושר.
              </small>
            </label>
          </div>
        </div>

        <div className="form-section">
          <h2>פרטים נוספים</h2>

          <div className="form-grid single">
            <label>
              תיאור

              <textarea
                name="description"
                value={
                  form.description
                }
                onChange={handleChange}
                rows={4}
              />
            </label>

            <label>
              פרטים נוספים

              <textarea
                name="additionalDetails"
                value={
                  form.additionalDetails
                }
                onChange={handleChange}
                rows={4}
              />
            </label>
          </div>
        </div>

        <div className="form-section">
          <h2>תמונה</h2>

          <label className="upload-box">
            <span>
              לחצי כאן להעלאת תמונה *
            </span>

            <small>
              מומלץ להעלות תמונה ברורה
              ואיכותית של השמלה
            </small>

            <input
              type="file"
              accept="image/*"
              onChange={handleImageChange}
              required
            />
          </label>

          {preview && (
            <div className="image-preview">
              <img
                src={preview}
                alt="תצוגה מקדימה של השמלה"
              />
            </div>
          )}
        </div>

        {/* =========================
            Payment
        ========================= */}

        <div className="listing-fee">
          <h2>
            תשלום עבור פרסום
          </h2>

          <p>
            עלות פרסום השמלה בקטלוג:
          </p>

          <div className="fee">
            <strong>5 ₪ בלבד</strong>
          </div>

          <div
            style={{
              marginTop: "20px",
              textAlign: "center",
            }}
          >
            <button
              type="button"
              className="secondary-button"
              onClick={() =>
                setShowBankDetails(
                  (current) => !current
                )
              }
            >
              {showBankDetails
                ? "הסתרת פרטי חשבון"
                : "פרטי חשבון לתשלום"}
            </button>
          </div>

          {showBankDetails && (
            <div
              style={{
                marginTop: "20px",
                padding: "20px",
                borderRadius: "12px",
                background: "#f8f8f8",
                textAlign: "right",
                lineHeight: "1.8",
              }}
            >
              <h3>
                פרטי חשבון לתשלום
              </h3>

              {/* החליפי כאן לפרטי החשבון האמיתיים */}

              <p>
                <strong>
                  בנק:
                </strong>{" "}
                שם הבנק
              </p>

              <p>
                <strong>
                  סניף:
                </strong>{" "}
                000
              </p>

              <p>
                <strong>
                  מספר חשבון:
                </strong>{" "}
                000000
              </p>

              <p>
                <strong>
                  שם בעל החשבון:
                </strong>{" "}
                שם בעל החשבון
              </p>

              <p
                style={{
                  marginTop: "15px",
                }}
              >
                לאחר ביצוע התשלום,
                יש לצרף כאן את אסמכתת
                התשלום.
              </p>
            </div>
          )}
        </div>

        {/* =========================
            Payment Proof
        ========================= */}

        <div className="form-section">
          <h2>
            אסמכתא לתשלום *
          </h2>

          <p className="form-section-description">
            לאחר ביצוע התשלום, יש
            להעלות צילום/קובץ של
            האסמכתא. המנהלת תבדוק
            את האסמכתא לפני אישור
            השמלה לפרסום.
          </p>

          <label className="upload-box">
            <span>
              לחצי כאן להעלאת אסמכתא *
            </span>

            <small>
              ניתן להעלות תמונה או PDF,
              עד 10MB
            </small>

            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={
                handlePaymentProofChange
              }
              required
            />
          </label>

          {form.paymentProof && (
            <div
              style={{
                marginTop: "15px",
                padding: "12px 16px",
                borderRadius: "10px",
                background: "#f8f8f8",
              }}
            >
              <strong>
                הקובץ שנבחר:
              </strong>{" "}
              {form.paymentProof.name}
            </div>
          )}
        </div>

        {successMessage && (
          <div className="success-message">
            {successMessage}
          </div>
        )}

        {errorMessage && (
          <div className="error-message">
            {errorMessage}
          </div>
        )}

        <div className="submit-section">
          <button
            type="submit"
            className="primary-button"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? "שולח..."
              : "שליחת השמלה והאסמכתא"}
          </button>

          <p>
            השמלה תופיע בקטלוג רק לאחר
            בדיקת האסמכתא ואישור
            המנהלת.
          </p>
        </div>
      </form>
    </main>
  );
}

export default AddDressPage;