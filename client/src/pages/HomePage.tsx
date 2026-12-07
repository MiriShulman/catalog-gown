import { Link } from "react-router-dom";

function HomePage() {
  return (
    <div className="app" dir="rtl">
      <header className="header">
        <div className="logo">קטלוג השמלות</div>

        <nav className="nav">
          <a href="#home">ראשי</a>
          <a href="#catalog">הקטלוג</a>
          <a href="#contact">פניות ציבור</a>
        </nav>
      </header>

      <main>
        <section id="home" className="hero">
          <div className="hero-content">
            <p className="eyebrow">קטלוג שמלות</p>

            <h1>
              מצאי את השמלה
              <br />
              שמתאימה לך
            </h1>

            <p className="hero-text">
              קטלוג שמלות מגוון, עם פרטים מלאים ודרך פשוטה ליצור קשר
              עם מציעת השמלה.
            </p>

            <div className="hero-buttons">
              <Link to="/add-dress" className="primary-button">
                הוספת שמלה לקטלוג
              </Link>

              <Link to="/get-catalog" className="secondary-button">
                קבלת הקטלוג
              </Link>
            </div>
          </div>

          <div className="hero-image">
            <div className="image-placeholder">
              <span>תמונת שמלה</span>
              <small>כאן תהיה התמונה הראשית</small>
            </div>
          </div>
        </section>

        <section id="catalog" className="features">
          <div className="section-heading">
            <p className="eyebrow">איך זה עובד?</p>
            <h2>הכול במקום אחד</h2>
          </div>

          <div className="feature-grid">
            <div className="feature-card">
              <div className="feature-number">01</div>
              <h3>הוספת שמלה</h3>
              <p>
                הכניסי את פרטי השמלה, העלי תמונה ובצעי תשלום.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-number">02</div>
              <h3>כניסה לקטלוג</h3>
              <p>
                לאחר שהתשלום מאושר, השמלה נכנסת אוטומטית למאגר
                ולקטלוג.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-number">03</div>
              <h3>קבלת הקטלוג</h3>
              <p>
                הזיני כתובת אימייל וקבלי את הקטלוג האחרון ישירות
                למייל.
              </p>
            </div>
          </div>
        </section>

        <section id="contact" className="contact-section">
          <div>
            <p className="eyebrow">צריכים עזרה?</p>
            <h2>יש לך שאלה?</h2>
            <p>ניתן לשלוח פנייה ונחזור אלייך בהקדם.</p>
          </div>

          <Link to="/contact" className="primary-button">
            לפניות הציבור
          </Link>
        </section>
      </main>

      <footer className="footer">
        <p>© 2026 קטלוג השמלות</p>
      </footer>
    </div>
  );
}

export default HomePage;