// import { useState } from 'react'
// import heroImg from './assets/hero.png'
// import reactLogo from './assets/react.svg'
// import viteLogo from './assets/vite.svg'
import './App.css'

import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import HomePage from "./pages/HomePage";
import AddDressPage from "./pages/AddDressPage";
import GetCatalogPage from "./pages/GetCatalogPage";
import ContactPage from "./pages/ContactPage";
import DressDetailsPage from "./pages/DressDetailsPage";
import AdminPage from "./pages/AdminPage";
import AdminLoginPage from "./pages/AdminLoginPage";

function ProtectedAdminRoute() {
  const token = sessionStorage.getItem("adminToken");

  if (!token) {
    return <Navigate to="/admin-login" replace />;
  }

  return <AdminPage />;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/add-dress" element={<AddDressPage />} />
        <Route path="/get-catalog" element={<GetCatalogPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/dress/:id" element={<DressDetailsPage />} />
        <Route path="/admin-login" element={<AdminLoginPage />} />
        <Route path="/admin" element={<ProtectedAdminRoute  />} />

      </Routes>
    
    </BrowserRouter>
  );
}

export default App;
