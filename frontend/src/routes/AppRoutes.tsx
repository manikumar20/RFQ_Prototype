import { Navigate, Route, Routes } from "react-router-dom";
import { PATHS } from "@/constants/paths";
import { RFQ_QUEUE_VIEWS } from "@/constants/rfq";
import {
  ADMIN_ROLES,
  SUPER_ADMIN_ROLES,
  USER_ONLY_ROLES,
} from "@/constants/roles";
import { AppLayout } from "@/layouts/AppLayout";
import { AuthLayout } from "@/layouts/AuthLayout";
import { LoginPage } from "@/pages/auth/LoginPage";
import {
  ManufacturerFormPage,
  ManufacturerListPage,
} from "@/pages/masters/ManufacturerPages";
import { ProductFormPage, ProductListPage } from "@/pages/masters/ProductPages";
import {
  SupplierFormPage,
  SupplierListPage,
} from "@/pages/masters/SupplierPages";
import { UserFormPage, UserListPage } from "@/pages/masters/UserPages";
import { ApprovalsPage } from "@/pages/approvals/ApprovalsPage";
import { DashboardPage } from "@/pages/dashboard/DashboardPage";
import { ProfilePage } from "@/pages/profile/ProfilePage";
import { ExchangeRatesPage } from "@/pages/rates/ExchangeRatesPage";
import { ReplyTriagePage } from "@/pages/replies/ReplyTriagePage";
import { RfqCreatePage } from "@/pages/rfq/RfqCreatePage";
import { RfqDetailPage } from "@/pages/rfq/RfqDetailPage";
import { RfqQueuePage } from "@/pages/rfq/RfqQueuePage";
import {
  TemplateFormPage,
  TemplateListPage,
} from "@/pages/templates/TemplatePages";
import { AuthGuard } from "@/routes/AuthGuard";
import { HomeRedirect } from "@/routes/HomeRedirect";
import { PublicOnly } from "@/routes/PublicOnly";
import { RoleGuard } from "@/routes/RoleGuard";

const AppRoutes = () => (
  <Routes>
    <Route element={<PublicOnly />}>
      <Route element={<AuthLayout />}>
        <Route path={PATHS.LOGIN} element={<LoginPage />} />
      </Route>
    </Route>

    <Route element={<AuthGuard />}>
      <Route element={<AppLayout />}>
        <Route path={PATHS.HOME} element={<HomeRedirect />} />
        <Route path={PATHS.DASHBOARD} element={<DashboardPage />} />
        <Route element={<RoleGuard roles={USER_ONLY_ROLES} />}>
          <Route
            path={PATHS.RFQ_MINE}
            element={<RfqQueuePage view={RFQ_QUEUE_VIEWS.MINE} />}
          />
        </Route>

        <Route element={<RoleGuard roles={ADMIN_ROLES} />}>
          <Route
            path={PATHS.RFQ_UNASSIGNED}
            element={<RfqQueuePage view={RFQ_QUEUE_VIEWS.UNASSIGNED} />}
          />
          <Route
            path={PATHS.RFQ_HISTORY}
            element={<RfqQueuePage view={RFQ_QUEUE_VIEWS.HISTORY} />}
          />
          <Route path={PATHS.RFQ_NEW} element={<RfqCreatePage />} />
          <Route path={PATHS.SUPPLIERS} element={<SupplierListPage />} />
          <Route path={PATHS.SUPPLIER_NEW} element={<SupplierFormPage />} />
          <Route path={PATHS.SUPPLIER_DETAIL} element={<SupplierFormPage />} />
          <Route
            path={PATHS.MANUFACTURERS}
            element={<ManufacturerListPage />}
          />
          <Route
            path={PATHS.MANUFACTURER_NEW}
            element={<ManufacturerFormPage />}
          />
          <Route
            path={PATHS.MANUFACTURER_DETAIL}
            element={<ManufacturerFormPage />}
          />
          <Route path={PATHS.PRODUCTS} element={<ProductListPage />} />
          <Route path={PATHS.PRODUCT_NEW} element={<ProductFormPage />} />
          <Route path={PATHS.PRODUCT_DETAIL} element={<ProductFormPage />} />
          <Route path={PATHS.EXCHANGE_RATES} element={<ExchangeRatesPage />} />
          <Route path={PATHS.TEMPLATES} element={<TemplateListPage />} />
          <Route path={PATHS.TEMPLATE_NEW} element={<TemplateFormPage />} />
          <Route path={PATHS.TEMPLATE_DETAIL} element={<TemplateFormPage />} />
        </Route>

        <Route element={<RoleGuard roles={SUPER_ADMIN_ROLES} />}>
          <Route path={PATHS.USERS} element={<UserListPage />} />
          <Route path={PATHS.USER_NEW} element={<UserFormPage />} />
          <Route path={PATHS.USER_DETAIL} element={<UserFormPage />} />
        </Route>

        <Route path={PATHS.RFQ_DETAIL} element={<RfqDetailPage />} />
        <Route path={PATHS.APPROVALS} element={<ApprovalsPage />} />
        <Route path={PATHS.REPLIES} element={<ReplyTriagePage />} />
        <Route path={PATHS.PROFILE} element={<ProfilePage />} />
      </Route>
    </Route>

    <Route path="*" element={<Navigate to={PATHS.HOME} replace />} />
  </Routes>
);

export default AppRoutes;
