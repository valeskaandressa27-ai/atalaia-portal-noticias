import { Route, Routes } from 'react-router-dom';
import { AdminArea, RequireAuth } from './components/AdminArea';
import { PublicLayout } from './components/PublicLayout';
import { ToastProvider } from './context/ToastContext';
import CategoriesPage from './pages/admin/CategoriesPage';
import AdminsPage from './pages/admin/AdminsPage';
import LoginPage from './pages/admin/LoginPage';
import SignupRequestPage from './pages/admin/SignupRequestPage';
import ForgotPasswordPage from './pages/admin/ForgotPasswordPage';
import ResetPasswordPage from './pages/admin/ResetPasswordPage';
import NewsFormPage from './pages/admin/NewsFormPage';
import NewsListPage from './pages/admin/NewsListPage';
import HomePage from './pages/HomePage';
import NewsDetailPage from './pages/NewsDetailPage';
import NotFoundPage from './pages/NotFoundPage';

export default function App() {
  return (
    <ToastProvider>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<HomePage />} />
          <Route path="noticias/:id" element={<NewsDetailPage />} />
        </Route>

        <Route path="admin" element={<AdminArea />}>
          <Route path="login" element={<LoginPage />} />
          <Route path="cadastro" element={<SignupRequestPage />} />
          <Route path="forgot-password" element={<ForgotPasswordPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route element={<RequireAuth />}>
            <Route index element={<NewsListPage />} />
            <Route path="noticias/nova" element={<NewsFormPage />} />
            <Route path="noticias/:id" element={<NewsFormPage />} />
            <Route path="categorias" element={<CategoriesPage />} />
            <Route path="administradores" element={<AdminsPage />} />
          </Route>
        </Route>

        <Route element={<PublicLayout />}>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </ToastProvider>
  );
}
