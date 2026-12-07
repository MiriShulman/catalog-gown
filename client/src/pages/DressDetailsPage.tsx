import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

type Dress = {
  _id: string;
  name: string;
  color: string;
  size: string;
  price: number;
  ownerName: string;
  phone: string;
  city: string;
  email?: string;
  description?: string;
  additionalDetails?: string;
  imageUrl: string;
};

function DressDetailsPage() {
  const { id } = useParams<{ id: string }>();

  const [dress, setDress] = useState<Dress | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchDress = async () => {
      try {
        const response = await fetch("http://localhost:5000/api/dresses");

        if (!response.ok) {
          throw new Error("לא ניתן לטעון את השמלה");
        }

        const dresses: Dress[] = await response.json();

        const foundDress = dresses.find((item) => item._id === id);

        if (!foundDress) {
          setError("השמלה לא נמצאה");
          return;
        }

        setDress(foundDress);
      } catch (err) {
        console.error(err);
        setError("אירעה שגיאה בטעינת השמלה");
      } finally {
        setLoading(false);
      }
    };

    fetchDress();
  }, [id]);

  if (loading) {
    return (
      <main className="dress-details-page" dir="rtl">
        <p>טוען...</p>
      </main>
    );
  }

  if (error || !dress) {
    return (
      <main className="dress-details-page" dir="rtl">
        <h1>אופס...</h1>
        <p>{error || "השמלה לא נמצאה"}</p>

        <Link to="/get-catalog">
          חזרה לקטלוג
        </Link>
      </main>
    );
  }

  const imageUrl = `http://localhost:5000${dress.imageUrl}`;

  return (
    <main className="dress-details-page" dir="rtl">
      <Link to="/get-catalog" className="back-link">
        ← חזרה לקטלוג
      </Link>

      <section className="dress-details">
        <div className="dress-details-image">
          <img
            src={imageUrl}
            alt={dress.name}
          />
        </div>

        <div className="dress-details-info">
          <p className="eyebrow">פרטי השמלה</p>

          <h1>{dress.name}</h1>

          <div className="dress-main-details">
            <div>
              <span>צבע</span>
              <strong>{dress.color}</strong>
            </div>

            <div>
              <span>מידה</span>
              <strong>{dress.size}</strong>
            </div>

            <div>
              <span>מחיר</span>
              <strong>{dress.price} ₪</strong>
            </div>

            <div>
              <span>עיר</span>
              <strong>{dress.city}</strong>
            </div>
          </div>

          {dress.description && (
            <div className="details-section">
              <h2>תיאור</h2>
              <p>{dress.description}</p>
            </div>
          )}

          {dress.additionalDetails && (
            <div className="details-section">
              <h2>פרטים נוספים</h2>
              <p>{dress.additionalDetails}</p>
            </div>
          )}

          <div className="owner-details">
            <h2>פרטי המשכיר/ה</h2>

            <p>
              <strong>שם:</strong> {dress.ownerName}
            </p>

            <p>
              <strong>עיר:</strong> {dress.city}
            </p>

            <p>
              <strong>טלפון:</strong> {dress.phone}
            </p>

            {dress.email && (
                <p>
                    <strong>אימייל:</strong>{" "}
                    <a
                    href={`mailto:${dress.email}`}
                    className="email-link"
                    >
                    {dress.email}
                    </a>
                </p>
                )}
          </div>
        </div>
      </section>
    </main>
  );
}

export default DressDetailsPage;