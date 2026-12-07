import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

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
  createdAt?: string;
};

function GetCatalogPage() {
  const [dresses, setDresses] = useState<Dress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [colorFilter, setColorFilter] = useState("");
  const [sizeFilter, setSizeFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");

  useEffect(() => {
    const fetchDresses = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await fetch(
          "http://localhost:5000/api/dresses"
        );

        if (!response.ok) {
          throw new Error("לא ניתן לטעון את הקטלוג");
        }

        const data: Dress[] = await response.json();

        setDresses(data);
      } catch (error) {
        console.error("Error fetching dresses:", error);
        setError("אירעה שגיאה בטעינת הקטלוג");
      } finally {
        setLoading(false);
      }
    };

    fetchDresses();
  }, []);

  const colors = useMemo(() => {
    return Array.from(
      new Set(
        dresses
          .map((dress) => dress.color)
          .filter(Boolean)
      )
    ).sort();
  }, [dresses]);

  const sizes = useMemo(() => {
    return Array.from(
      new Set(
        dresses
          .map((dress) => dress.size)
          .filter(Boolean)
      )
    ).sort();
  }, [dresses]);

  const cities = useMemo(() => {
    return Array.from(
      new Set(
        dresses
          .map((dress) => dress.city)
          .filter(Boolean)
      )
    ).sort();
  }, [dresses]);

  const filteredDresses = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    const minimumPrice =
      minPrice === "" ? null : Number(minPrice);

    const maximumPrice =
      maxPrice === "" ? null : Number(maxPrice);

    return dresses.filter((dress) => {
      const matchesSearch =
        normalizedSearch === "" ||
        dress.name.toLowerCase().includes(normalizedSearch);

      const matchesColor =
        colorFilter === "" ||
        dress.color === colorFilter;

      const matchesSize =
        sizeFilter === "" ||
        dress.size === sizeFilter;

      const matchesCity =
        cityFilter === "" ||
        dress.city === cityFilter;

      const matchesMinPrice =
        minimumPrice === null ||
        dress.price >= minimumPrice;

      const matchesMaxPrice =
        maximumPrice === null ||
        dress.price <= maximumPrice;

      return (
        matchesSearch &&
        matchesColor &&
        matchesSize &&
        matchesCity &&
        matchesMinPrice &&
        matchesMaxPrice
      );
    });
  }, [
    dresses,
    search,
    colorFilter,
    sizeFilter,
    cityFilter,
    minPrice,
    maxPrice,
  ]);

  const clearFilters = () => {
    setSearch("");
    setColorFilter("");
    setSizeFilter("");
    setCityFilter("");
    setMinPrice("");
    setMaxPrice("");
  };

  const hasFilters =
    search !== "" ||
    colorFilter !== "" ||
    sizeFilter !== "" ||
    cityFilter !== "" ||
    minPrice !== "" ||
    maxPrice !== "";

  return (
    <main className="catalog-page" dir="rtl">
      <section className="catalog-header">
        <p className="eyebrow">קטלוג השמלות</p>

        <h1>השמלות שלנו</h1>

        <p>
          מצאי את השמלה שמתאימה לך ולחצי עליה כדי לקבל את כל הפרטים.
        </p>
      </section>

      {!loading && !error && dresses.length > 0 && (
        <section className="catalog-filters">
          <div className="filter-search">
            <label htmlFor="dress-search">
              חיפוש לפי שם
            </label>

            <input
              id="dress-search"
              type="text"
              placeholder="חפשי שמלה..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />
          </div>

          <div className="filter-grid">
            <label>
              צבע
              <select
                value={colorFilter}
                onChange={(event) =>
                  setColorFilter(event.target.value)
                }
              >
                <option value="">כל הצבעים</option>

                {colors.map((color) => (
                  <option key={color} value={color}>
                    {color}
                  </option>
                ))}
              </select>
            </label>

            <label>
              מידה
              <select
                value={sizeFilter}
                onChange={(event) =>
                  setSizeFilter(event.target.value)
                }
              >
                <option value="">כל המידות</option>

                {sizes.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>

            <label>
              עיר
              <select
                value={cityFilter}
                onChange={(event) =>
                  setCityFilter(event.target.value)
                }
              >
                <option value="">כל הערים</option>

                {cities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </label>

            <label>
              מחיר מינימום
              <input
                type="number"
                min="0"
                placeholder="מ־"
                value={minPrice}
                onChange={(event) =>
                  setMinPrice(event.target.value)
                }
              />
            </label>

            <label>
              מחיר מקסימום
              <input
                type="number"
                min="0"
                placeholder="עד"
                value={maxPrice}
                onChange={(event) =>
                  setMaxPrice(event.target.value)
                }
              />
            </label>
          </div>

          <div className="filter-actions">
            <p>
              נמצאו{" "}
              <strong>{filteredDresses.length}</strong>{" "}
              שמלות
            </p>

            {hasFilters && (
              <button
                type="button"
                className="secondary-button"
                onClick={clearFilters}
              >
                ניקוי סינון
              </button>
            )}
          </div>
        </section>
      )}

      {loading && (
        <div className="catalog-message">
          טוען את השמלות...
        </div>
      )}

      {error && (
        <div className="catalog-error">
          {error}
        </div>
      )}

      {!loading && !error && dresses.length === 0 && (
        <div className="catalog-message">
          עדיין לא נוספו שמלות לקטלוג.
        </div>
      )}

      {!loading &&
        !error &&
        dresses.length > 0 &&
        filteredDresses.length === 0 && (
          <div className="catalog-message">
            <p>לא נמצאו שמלות התואמות את הסינון.</p>

            <button
              type="button"
              className="secondary-button"
              onClick={clearFilters}
            >
              ניקוי סינון
            </button>
          </div>
        )}

      {!loading &&
        !error &&
        filteredDresses.length > 0 && (
          <section className="dress-grid">
            {filteredDresses.map((dress) => (
              <Link
                key={dress._id}
                to={`/dress/${dress._id}`}
                className="dress-card-link"
              >
                <article className="dress-card">
                  <div className="dress-image-wrapper">
                    <img
                      src={`http://localhost:5000${dress.imageUrl}`}
                      alt={dress.name}
                      className="dress-image"
                    />
                  </div>

                  <div className="dress-card-content">
                    <h2>{dress.name}</h2>

                    <div className="dress-details">
                      <p>
                        <strong>צבע:</strong>{" "}
                        {dress.color}
                      </p>

                      <p>
                        <strong>מידה:</strong>{" "}
                        {dress.size}
                      </p>

                      <p>
                        <strong>מחיר:</strong>{" "}
                        {dress.price} ₪
                      </p>
                    </div>

                    {dress.description && (
                      <p className="dress-short-description">
                        {dress.description}
                      </p>
                    )}

                    <div className="view-dress">
                      לצפייה בפרטים המלאים
                    </div>
                  </div>
                </article>
              </Link>
            ))}
          </section>
        )}
    </main>
  );
}

export default GetCatalogPage;
