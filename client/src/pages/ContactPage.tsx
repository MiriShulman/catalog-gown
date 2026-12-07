import { useState } from "react";
import type { FormEvent } from "react";

function ContactPage() {
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    message: "",
  });

  const handleChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    setForm({
      ...form,
      [event.target.name]: event.target.value,
    });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    alert("הפנייה התקבלה בהצלחה!");

    setForm({
      name: "",
      phone: "",
      email: "",
      message: "",
    });
  };

  return (
    <main className="contact-page" dir="rtl">
      <section className="contact-header">
        <p className="eyebrow">פניות הציבור</p>

        <h1>איך אפשר לעזור?</h1>

        <p>
          השאירי לנו הודעה ונחזור אלייך בהקדם.
        </p>
      </section>

      <form className="contact-form" onSubmit={handleSubmit}>
        <div className="contact-grid">
          <label>
            שם *
            <input
              type="text"
              name="name"
              value={form.name}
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
        </div>

        <label>
          אימייל
          <input
            type="email"
            name="email"
            value={form.email}
            onChange={handleChange}
          />
        </label>

        <label>
          תוכן הפנייה *
          <textarea
            name="message"
            value={form.message}
            onChange={handleChange}
            rows={7}
            required
          />
        </label>

        <button type="submit" className="primary-button">
          שליחת פנייה
        </button>
      </form>
    </main>
  );
}

export default ContactPage;