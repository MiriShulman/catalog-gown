import {
  useEffect,
  useState,
} from "react";

import type {
  ChangeEvent,
  FormEvent,
} from "react";

type Dress = {
  _id: string;
  name: string;
  color: string;
  size: string;
  price: number;
  ownerName: string;
  phone: string;
  email?: string;
  city: string;
  description?: string;
  additionalDetails?: string;
  imageUrl: string;
  paymentProofUrl?: string;
  status?: "pending" | "approved";
  createdAt?: string;
};

type CatalogSettings = {
  mode: "uploaded_pdf" | "automatic";
  pdfPath: string;
  originalFilename: string;
};

type EditForm = {
  name: string;
  color: string;
  size: string;
  price: string;
  uploaderName: string;
  phone: string;
  email: string;
  city: string;
  description: string;
  additionalDetails: string;
  image: File | null;
};

const API_URL = "http://localhost:5000";


function PaymentProofViewer({
  dressId,
  paymentProofUrl,
}: {
  dressId: string;
  paymentProofUrl: string;
}) {
  const [fileUrl, setFileUrl] =
    useState<string | null>(null);

  const [error, setError] =
    useState("");

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;

    const loadProof = async () => {
      try {
        const token =
          sessionStorage.getItem("adminToken");

        if (!token) {
          window.location.href = "/admin-login";
          return;
        }

        const response = await fetch(
          `${API_URL}/api/admin/dresses/${dressId}/payment-proof`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (response.status === 401) {
          sessionStorage.removeItem("adminToken");
          window.location.href = "/admin-login";
          return;
        }

        if (!response.ok) {
          throw new Error("לא ניתן לטעון את אסמכתת התשלום");
        }

        const blob = await response.blob();

        if (cancelled) return;

        objectUrl = URL.createObjectURL(blob);
        setFileUrl(objectUrl);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "שגיאה בטעינת האסמכתה"
          );
        }
      }
    };

    loadProof();

    return () => {
      cancelled = true;

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [dressId]);

  if (error) {
    return <p>{error}</p>;
  }

  if (!fileUrl) {
    return <p>טוען אסמכתה...</p>;
  }

  const isImage =
    /\.(jpg|jpeg|png|webp)$/i.test(
      paymentProofUrl
    );

  return (
    <>
      {isImage ? (
        <img
          src={fileUrl}
          alt="אסמכתת תשלום"
          style={{
            width: "100%",
            maxWidth: "350px",
            maxHeight: "400px",
            objectFit: "contain",
            display: "block",
            margin: "10px auto",
            borderRadius: "8px",
          }}
        />
      ) : (
        <p>קובץ האסמכתה הוא PDF.</p>
      )}

      <a
        href={fileUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="secondary-button"
        style={{
          display: "inline-block",
          marginTop: "10px",
          textDecoration: "none",
        }}
      >
        פתיחת האסמכתה
      </a>
    </>
  );
}


function AdminDressImage({
  dressId,
  alt,
  className,
}: {
  dressId: string;
  alt: string;
  className?: string;
}) {
  const [imageUrl, setImageUrl] =
    useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    const loadImage = async () => {
      try {
        const token =
          sessionStorage.getItem("adminToken");

        if (!token) {
          window.location.href = "/admin-login";
          return;
        }

        const response = await fetch(
          `${API_URL}/api/admin/dresses/${dressId}/image`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (response.status === 401) {
          sessionStorage.removeItem("adminToken");
          window.location.href = "/admin-login";
          return;
        }

        if (!response.ok) {
          throw new Error("Image loading failed");
        }

        const blob = await response.blob();

        if (cancelled) return;

        objectUrl = URL.createObjectURL(blob);
        setImageUrl(objectUrl);
      } catch (error) {
        console.error("Admin image error:", error);
      }
    };

    loadImage();

    return () => {
      cancelled = true;

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [dressId]);

  if (!imageUrl) {
    return <div className={className}>טוען תמונה...</div>;
  }

  return (
    <img
      src={imageUrl}
      alt={alt}
      className={className}
    />
  );
}

function AdminPage() {
  const [dresses, setDresses] =
    useState<Dress[]>([]);

  const [loading, setLoading] =
    useState(true);

  const [errorMessage, setErrorMessage] =
    useState("");

  const [successMessage, setSuccessMessage] =
    useState("");

  const [editingDress, setEditingDress] =
    useState<Dress | null>(null);

  const [catalogSettings, setCatalogSettings] =
  useState<CatalogSettings | null>(null);

  const [catalogPdf, setCatalogPdf] =
    useState<File | null>(null);

  const [isUploadingCatalog, setIsUploadingCatalog] =
    useState(false);

  const [isSavingCatalogMode, setIsSavingCatalogMode] =
    useState(false);
  const [editForm, setEditForm] =
    useState<EditForm>({
      name: "",
      color: "",
      size: "",
      price: "",
      uploaderName: "",
      phone: "",
      email: "",
      city: "",
      description: "",
      additionalDetails: "",
      image: null,
    });

  const [editPreview, setEditPreview] =
    useState<string | null>(null);

  const [isSaving, setIsSaving] =
    useState(false);

  const [deletingId, setDeletingId] =
    useState<string | null>(null);

  const [approvingId, setApprovingId] =
    useState<string | null>(null);

  const getAdminToken = () => {
    return sessionStorage.getItem(
      "adminToken"
    );
  };

  const adminHeaders = () => {
    const token = getAdminToken();

    return {
      Authorization: `Bearer ${token}`,
    };
  };

  const handleUnauthorized = () => {
    sessionStorage.removeItem(
      "adminToken"
    );

    window.location.href =
      "/admin-login";
  };

  const fetchDresses = async () => {
    try {
      setLoading(true);
      setErrorMessage("");

      const response = await fetch(
        `${API_URL}/api/admin/dresses`,
        {
          headers: {
            ...adminHeaders(),
          },
        }
      );

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      if (!response.ok) {
        throw new Error(
          "לא ניתן לטעון את השמלות"
        );
      }

      const data: Dress[] =
        await response.json();

      setDresses(data);
    } catch (error) {
      console.error(error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "אירעה שגיאה בטעינת השמלות"
      );
    } finally {
      setLoading(false);
    }
  };

  const fetchCatalogSettings = async () => {
    try {
      const response = await fetch(
        `${API_URL}/api/admin/catalog-settings`,
        {
          headers: adminHeaders(),
        }
      );

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "שגיאה בטעינת הגדרות הקטלוג"
        );
      }

      setCatalogSettings(data.settings);
    } catch (error) {
      console.error(error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "שגיאה בטעינת הגדרות הקטלוג"
      );
    }
  };

  const handleUploadCatalogPdf = async () => {
  if (!catalogPdf) {
    setErrorMessage("יש לבחור קובץ PDF");
    return;
  }

  setIsUploadingCatalog(true);
  setErrorMessage("");
  setSuccessMessage("");

  try {
    const formData = new FormData();

    formData.append("catalogPdf", catalogPdf);

    const response = await fetch(
      `${API_URL}/api/admin/catalog-settings/pdf`,
      {
        method: "POST",
        headers: adminHeaders(),
        body: formData,
      }
    );

    if (response.status === 401) {
      handleUnauthorized();
      return;
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "שגיאה בהעלאת הקטלוג"
      );
    }

    setCatalogSettings(data.settings);
    setCatalogPdf(null);

    setSuccessMessage("קובץ הקטלוג הועלה בהצלחה!");
  } catch (error) {
    console.error(error);

    setErrorMessage(
      error instanceof Error
        ? error.message
        : "שגיאה בהעלאת הקטלוג"
    );
  } finally {
    setIsUploadingCatalog(false);
  }
};

const handleCatalogModeChange = async (
  mode: "uploaded_pdf" | "automatic"
) => {
  setIsSavingCatalogMode(true);
  setErrorMessage("");
  setSuccessMessage("");

  try {
    const response = await fetch(
      `${API_URL}/api/admin/catalog-settings/mode`,
      {
        method: "PUT",
        headers: {
          ...adminHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mode }),
      }
    );

    if (response.status === 401) {
      handleUnauthorized();
      return;
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "שגיאה בשינוי מצב הקטלוג"
      );
    }

    setCatalogSettings(data.settings);

    setSuccessMessage("הגדרות הקטלוג נשמרו בהצלחה!");
  } catch (error) {
    console.error(error);

    setErrorMessage(
      error instanceof Error
        ? error.message
        : "שגיאה בשינוי מצב הקטלוג"
    );
  } finally {
    setIsSavingCatalogMode(false);
  }
};

useEffect(() => {
  const token = getAdminToken();

  if (!token) {
    window.location.href = "/admin-login";
    return;
  }

  fetchDresses();
  fetchCatalogSettings();
}, []);

  const handleEditClick = (
    dress: Dress
  ) => {
    setEditingDress(dress);

    setEditForm({
      name: dress.name,
      color: dress.color,
      size: dress.size,
      price: String(dress.price),
      uploaderName: dress.ownerName,
      phone: dress.phone,
      email: dress.email || "",
      city: dress.city,
      description:
        dress.description || "",
      additionalDetails:
        dress.additionalDetails || "",
      image: null,
    });

    setEditPreview(null);

    setSuccessMessage("");
    setErrorMessage("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  const handleEditChange = (
    event: ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement
    >
  ) => {
    const { name, value } =
      event.target;

    setEditForm((current) => ({
      ...current,
      [name]: value,
    }));
  };

  const handleEditImageChange = (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file =
      event.target.files?.[0];

    if (!file) {
      return;
    }

    setEditForm((current) => ({
      ...current,
      image: file,
    }));

    setEditPreview(
      URL.createObjectURL(file)
    );
  };

  const handleCancelEdit = () => {
    setEditingDress(null);

    setEditForm({
      name: "",
      color: "",
      size: "",
      price: "",
      uploaderName: "",
      phone: "",
      email: "",
      city: "",
      description: "",
      additionalDetails: "",
      image: null,
    });

    setEditPreview(null);
  };

  const handleUpdate = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    if (!editingDress) {
      return;
    }

    setErrorMessage("");
    setSuccessMessage("");

    const numericPrice =
      Number(editForm.price);

    if (
      numericPrice < 0 ||
      numericPrice > 400
    ) {
      setErrorMessage(
        "המחיר יכול להיות עד 400 ₪"
      );
      return;
    }

    setIsSaving(true);

    try {
      const formData =
        new FormData();

      formData.append(
        "name",
        editForm.name
      );

      formData.append(
        "color",
        editForm.color
      );

      formData.append(
        "size",
        editForm.size
      );

      formData.append(
        "price",
        editForm.price
      );

      formData.append(
        "uploaderName",
        editForm.uploaderName
      );

      formData.append(
        "phone",
        editForm.phone
      );

      formData.append(
        "email",
        editForm.email
      );

      formData.append(
        "city",
        editForm.city
      );

      formData.append(
        "description",
        editForm.description
      );

      formData.append(
        "additionalDetails",
        editForm.additionalDetails
      );

      if (editForm.image) {
        formData.append(
          "image",
          editForm.image
        );
      }

      const response =
        await fetch(
          `${API_URL}/api/dresses/${editingDress._id}`,
          {
            method: "PUT",
            headers: {
              ...adminHeaders(),
            },
            body: formData,
          }
        );

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data.message ||
            "אירעה שגיאה בעדכון השמלה"
        );
      }

      setSuccessMessage(
        "השמלה עודכנה בהצלחה"
      );

      handleCancelEdit();

      await fetchDresses();
    } catch (error) {
      console.error(error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "אירעה שגיאה בעדכון השמלה"
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleApprove = async (
    dress: Dress
  ) => {
    if (!dress.paymentProofUrl) {
      setErrorMessage(
        "לא נמצאה אסמכתא לתשלום עבור השמלה"
      );
      return;
    }

    const confirmed =
      window.confirm(
        `האם לבדוק את האסמכתא ולאשר ולפרסם את השמלה "${dress.name}" בקטלוג?`
      );

    if (!confirmed) {
      return;
    }

    setApprovingId(dress._id);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const response =
        await fetch(
          `${API_URL}/api/admin/dresses/${dress._id}/approve`,
          {
            method: "PUT",
            headers: {
              ...adminHeaders(),
            },
          }
        );

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data.message ||
            "אירעה שגיאה באישור השמלה"
        );
      }

      setSuccessMessage(
        "השמלה אושרה והוצגה בקטלוג"
      );

      await fetchDresses();
    } catch (error) {
      console.error(error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "אירעה שגיאה באישור השמלה"
      );
    } finally {
      setApprovingId(null);
    }
  };

  const handleDelete = async (
    dress: Dress
  ) => {
    const confirmed =
      window.confirm(
        `האם את בטוחה שברצונך למחוק את השמלה "${dress.name}"?`
      );

    if (!confirmed) {
      return;
    }

    setDeletingId(dress._id);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const response =
        await fetch(
          `${API_URL}/api/dresses/${dress._id}`,
          {
            method: "DELETE",
            headers: {
              ...adminHeaders(),
            },
          }
        );

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data.message ||
            "אירעה שגיאה במחיקת השמלה"
        );
      }

      setDresses((current) =>
        current.filter(
          (item) =>
            item._id !== dress._id
        )
      );

      setSuccessMessage(
        "השמלה נמחקה בהצלחה"
      );

      if (
        editingDress?._id ===
        dress._id
      ) {
        handleCancelEdit();
      }
    } catch (error) {
      console.error(error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "אירעה שגיאה במחיקת השמלה"
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(
      "adminToken"
    );

    window.location.href =
      "/admin-login";
  };

  const pendingDresses =
    dresses.filter(
      (dress) =>
        dress.status === "pending"
    );

  const approvedDresses =
    dresses.filter(
      (dress) =>
        dress.status === "approved"
    );

  if (loading) {
    return (
      <main
        className="catalog-page"
        dir="rtl"
      >
        <div className="catalog-message">
          <p>טוען שמלות...</p>
        </div>
      </main>
    );
  }

  return (
    <main
      className="catalog-page"
      dir="rtl"
    >
      <section className="catalog-header">
        <p className="eyebrow">
          ניהול האתר
        </p>

        <h1>
          ניהול שמלות
        </h1>

        <p>
          כאן ניתן לצפות, לערוך,
          לאשר ולמחוק שמלות
          מהקטלוג.
        </p>

        <button
          type="button"
          className="secondary-button"
          onClick={handleLogout}
          style={{
            marginTop: "20px",
          }}
        >
          יציאה מניהול
        </button>
      </section>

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


<section
  className="form-section"
  style={{ marginTop: "30px" }}
>
  <h2>הגדרות קטלוג</h2>

  <p>
    כאן ניתן לבחור איזה קטלוג יישלח למי שמבקש לקבל אותו במייל.
  </p>

  <div
    style={{
      padding: "20px",
      border: "1px solid #ddd",
      borderRadius: "12px",
      marginTop: "20px",
    }}
  >
    <h3>1. קובץ PDF קבוע</h3>

    <p>
      העלאת קטלוג מוכן מהמחשב. הקובץ יישמר בשרת
      וישמש לשליחת הקטלוג במייל.
    </p>

    {catalogSettings?.originalFilename && (
      <p>
        <strong>הקובץ הנוכחי:</strong>{" "}
        {catalogSettings.originalFilename}
      </p>
    )}

    {!catalogSettings?.originalFilename && (
      <p>עדיין לא הועלה קובץ קטלוג.</p>
    )}

    <label className="upload-box">
      <span>בחירת קובץ PDF</span>

      <input
        type="file"
        accept=".pdf,application/pdf"
        onChange={(event) => {
          setCatalogPdf(
            event.target.files?.[0] || null
          );
        }}
      />
    </label>

    {catalogPdf && (
      <p>
        קובץ שנבחר: {catalogPdf.name}
      </p>
    )}

    <button
      type="button"
      className="primary-button"
      onClick={handleUploadCatalogPdf}
      disabled={!catalogPdf || isUploadingCatalog}
      style={{ marginTop: "15px" }}
    >
      {isUploadingCatalog
        ? "מעלה קובץ..."
        : "העלאת הקטלוג"}
    </button>

    <button
      type="button"
      className={
        catalogSettings?.mode === "uploaded_pdf"
          ? "primary-button"
          : "secondary-button"
      }
      onClick={() =>
        handleCatalogModeChange("uploaded_pdf")
      }
      disabled={
        isSavingCatalogMode ||
        !catalogSettings?.pdfPath
      }
      style={{
        display: "block",
        marginTop: "15px",
      }}
    >
      {catalogSettings?.mode === "uploaded_pdf"
        ? "✓ מצב שליחת PDF קבוע פעיל"
        : "בחירת PDF קבוע לשליחה"}
    </button>
  </div>

  <div
    style={{
      padding: "20px",
      border: "1px solid #ddd",
      borderRadius: "12px",
      marginTop: "20px",
    }}
  >
    <h3>2. קטלוג אוטומטי</h3>

    <p>
      יצירת PDF חדש בכל בקשה, מתוך השמלות
      שאושרו ומופיעות באתר.
    </p>

    <button
      type="button"
      className={
        catalogSettings?.mode === "automatic"
          ? "primary-button"
          : "secondary-button"
      }
      onClick={() =>
        handleCatalogModeChange("automatic")
      }
      disabled={
        isSavingCatalogMode ||
        !catalogSettings
      }
    >
      {catalogSettings?.mode === "automatic"
        ? "✓ מצב קטלוג אוטומטי פעיל"
        : "בחירת קטלוג אוטומטי"}
    </button>
  </div>

  {isSavingCatalogMode && (
    <p>שומר הגדרות...</p>
  )}
</section>

      {editingDress && (
        <section className="form-section">
          <h2>
            עריכת שמלה
          </h2>

          <form
            onSubmit={handleUpdate}
          >
            <div className="form-grid">
              <label>
                שם השמלה *
                <input
                  type="text"
                  name="name"
                  value={
                    editForm.name
                  }
                  onChange={
                    handleEditChange
                  }
                  required
                />
              </label>

              <label>
                צבע *
                <input
                  type="text"
                  name="color"
                  value={
                    editForm.color
                  }
                  onChange={
                    handleEditChange
                  }
                  required
                />
              </label>

              <label>
                מידה *
                <input
                  type="text"
                  name="size"
                  value={
                    editForm.size
                  }
                  onChange={
                    handleEditChange
                  }
                  required
                />
              </label>

              <label>
                מחיר (₪) *
                <input
                  type="number"
                  name="price"
                  value={
                    editForm.price
                  }
                  onChange={
                    handleEditChange
                  }
                  min="0"
                  max="400"
                  required
                />
              </label>

              <label>
                שם המשכיר/ה *
                <input
                  type="text"
                  name="uploaderName"
                  value={
                    editForm.uploaderName
                  }
                  onChange={
                    handleEditChange
                  }
                  required
                />
              </label>

              <label>
                טלפון *
                <input
                  type="tel"
                  name="phone"
                  value={
                    editForm.phone
                  }
                  onChange={
                    handleEditChange
                  }
                  required
                />
              </label>

              <label>
                עיר *
                <input
                  type="text"
                  name="city"
                  value={
                    editForm.city
                  }
                  onChange={
                    handleEditChange
                  }
                  required
                />
              </label>

              <label>
                אימייל
                <input
                  type="email"
                  name="email"
                  value={
                    editForm.email
                  }
                  onChange={
                    handleEditChange
                  }
                />
              </label>
            </div>

            <div className="form-grid single">
              <label>
                תיאור
                <textarea
                  name="description"
                  value={
                    editForm.description
                  }
                  onChange={
                    handleEditChange
                  }
                  rows={4}
                />
              </label>

              <label>
                פרטים נוספים
                <textarea
                  name="additionalDetails"
                  value={
                    editForm.additionalDetails
                  }
                  onChange={
                    handleEditChange
                  }
                  rows={4}
                />
              </label>
            </div>

            <div className="form-section">
              <h2>
                החלפת תמונה
              </h2>

              <label className="upload-box">
                <span>
                  לחצי כאן להעלאת
                  תמונה חדשה
                </span>

                <small>
                  אם לא תעלי תמונה
                  חדשה, התמונה
                  הנוכחית תישאר.
                </small>

                <input
                  type="file"
                  accept="image/*"
                  onChange={
                    handleEditImageChange
                  }
                />
              </label>

              {editPreview && (
                <div className="image-preview">
                  <img
                    src={editPreview}
                    alt="תצוגה מקדימה"
                  />
                </div>
              )}
            </div>

            <div className="submit-section">
              <button
                type="submit"
                className="primary-button"
                disabled={isSaving}
              >
                {isSaving
                  ? "שומר..."
                  : "שמור שינויים"}
              </button>

              <button
                type="button"
                className="secondary-button"
                onClick={
                  handleCancelEdit
                }
                disabled={isSaving}
                style={{
                  marginRight:
                    "12px",
                }}
              >
                ביטול
              </button>
            </div>
          </form>
        </section>
      )}

      {/* ========================= */}
      {/* Pending Dresses */}
      {/* ========================= */}

      {pendingDresses.length >
        0 && (
        <section>
          <div className="section-heading">
            <h2>
              ממתינות לאישור
            </h2>

            <p>
              {
                pendingDresses.length
              } שמלות ממתינות
              לטיפול
            </p>
          </div>

          <div className="dress-grid">
            {pendingDresses.map(
              (dress) => (
                <div
                  className="dress-card"
                  key={dress._id}
                >
                  <div className="dress-image-wrapper">
                    <AdminDressImage
                      dressId={dress._id}
                      alt={dress.name}
                      className="dress-image"
                    />
                    
                  </div>

                  <div className="dress-card-content">
                    <h2>
                      {dress.name}
                    </h2>

                    <div className="dress-details">
                      <p>
                        <strong>
                          צבע:
                        </strong>{" "}
                        {
                          dress.color
                        }
                      </p>

                      <p>
                        <strong>
                          מידה:
                        </strong>{" "}
                        {
                          dress.size
                        }
                      </p>

                      <p>
                        <strong>
                          מחיר:
                        </strong>{" "}
                        {
                          dress.price
                        } ₪
                      </p>

                      <p>
                        <strong>
                          שם:
                        </strong>{" "}
                        {
                          dress.ownerName
                        }
                      </p>

                      <p>
                        <strong>
                          טלפון:
                        </strong>{" "}
                        {
                          dress.phone
                        }
                      </p>

                      <p>
                        <strong>
                          עיר:
                        </strong>{" "}
                        {
                          dress.city
                        }
                      </p>
                    </div>

                    {/* ========================= */}
                    {/* Payment Proof */}
                    {/* ========================= */}

                    <div
                      style={{
                        marginTop:
                          "20px",
                        padding:
                          "15px",
                        border:
                          "1px solid #ddd",
                        borderRadius:
                          "10px",
                      }}
                    >
                      <h3>
                        אסמכתא לתשלום
                      </h3>

                      {dress.paymentProofUrl ? (
                        <PaymentProofViewer
                          dressId={dress._id}
                          paymentProofUrl={dress.paymentProofUrl}
                        />
                      ) : (
                        <p>לא נמצאה אסמכתא לתשלום.</p>
                      )}                    
                      </div>

                    {/* ========================= */}
                    {/* Actions */}
                    {/* ========================= */}

                    <div
                      style={{
                        display:
                          "flex",
                        gap: "10px",
                        flexWrap:
                          "wrap",
                        marginTop:
                          "20px",
                      }}
                    >
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() =>
                          handleApprove(
                            dress
                          )
                        }
                        disabled={
                          approvingId ===
                          dress._id
                        }
                      >
                        {approvingId ===
                        dress._id
                          ? "מאשר..."
                          : "אישור ופרסום"}
                      </button>

                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() =>
                          handleEditClick(
                            dress
                          )
                        }
                      >
                        עריכה
                      </button>

                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() =>
                          handleDelete(
                            dress
                          )
                        }
                        disabled={
                          deletingId ===
                          dress._id
                        }
                      >
                        {deletingId ===
                        dress._id
                          ? "מוחק..."
                          : "מחיקה"}
                      </button>
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        </section>
      )}

      {/* ========================= */}
      {/* Approved Dresses */}
      {/* ========================= */}

      <section
        style={{
          marginTop: "80px",
        }}
      >
        <div className="section-heading">
          <h2>
            שמלות בקטלוג
          </h2>
        </div>

        {approvedDresses.length ===
        0 ? (
          <div className="catalog-message">
            <p>
              אין כרגע שמלות
              בקטלוג.
            </p>
          </div>
        ) : (
          <div className="dress-grid">
            {approvedDresses.map(
              (dress) => (
                <div
                  className="dress-card"
                  key={dress._id}
                >
                  <div className="dress-image-wrapper">
                    <AdminDressImage
                      dressId={dress._id}
                      alt={dress.name}
                      className="dress-image"
                    />
                  </div>

                  <div className="dress-card-content">
                    <h2>
                      {dress.name}
                    </h2>

                    <div className="dress-details">
                      <p>
                        <strong>
                          צבע:
                        </strong>{" "}
                        {
                          dress.color
                        }
                      </p>

                      <p>
                        <strong>
                          מידה:
                        </strong>{" "}
                        {
                          dress.size
                        }
                      </p>

                      <p>
                        <strong>
                          מחיר:
                        </strong>{" "}
                        {
                          dress.price
                        } ₪
                      </p>

                      <p>
                        <strong>
                          שם:
                        </strong>{" "}
                        {
                          dress.ownerName
                        }
                      </p>

                      <p>
                        <strong>
                          טלפון:
                        </strong>{" "}
                        {
                          dress.phone
                        }
                      </p>

                      <p>
                        <strong>
                          עיר:
                        </strong>{" "}
                        {
                          dress.city
                        }
                      </p>
                    </div>

                    {dress.description && (
                      <p className="dress-short-description">
                        {
                          dress.description
                        }
                      </p>
                    )}
                  <div className="payment-proof-section">
                    <h3>אסמכתא לתשלום</h3>

                    {dress.paymentProofUrl ? (
                      <PaymentProofViewer
                        dressId={dress._id}
                        paymentProofUrl={dress.paymentProofUrl}
                      />
                    ) : (
                      <p>לא נמצאה אסמכתא לתשלום.</p>
                    )}
                  </div>
                    <div
                      style={{
                        display:
                          "flex",
                        gap: "10px",
                        flexWrap:
                          "wrap",
                      }}
                    >
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() =>
                          handleEditClick(
                            dress
                          )
                        }
                      >
                        עריכה
                      </button>

                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() =>
                          handleDelete(
                            dress
                          )
                        }
                        disabled={
                          deletingId ===
                          dress._id
                        }
                      >
                        {deletingId ===
                        dress._id
                          ? "מוחק..."
                          : "מחיקה"}
                      </button>
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        )}
      </section>
    </main>
  );
}

export default AdminPage;