import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Pencil, Trash2, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { Field, PageActions } from "@/components/feedback/PageStatus";
import { FormPage } from "@/components/layout/FormPage";
import { ListPage } from "@/components/layout/ListPage";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable, TableCell, TableHead } from "@/components/table/DataTable";
import { PATHS, userDetailPath } from "@/constants/paths";
import { ALL_ROLES, ROLE_LABELS, type UserRole } from "@/constants/roles";
import { ApiError } from "@/services/client";
import {
  createUser,
  deleteUser,
  getUser,
  listUsersPaged,
  updateUser,
} from "@/services/usersService";
import { usePagedList } from "@/lib/usePagedList";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import type { User, UserInput } from "@/types/rfq";

type UserFormState = {
  name: string;
  email: string;
  role: UserRole | "";
  password: string;
};

const emptyUser = (): UserFormState => ({
  name: "",
  email: "",
  role: "",
  password: "",
});

const roleFromValue = (value: string): UserRole | "" => {
  const role = Number(value);
  return ALL_ROLES.includes(role as UserRole) ? (role as UserRole) : "";
};

export const UserListPage = () => {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [reloadToken, setReloadToken] = useState(0);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState(false);

  const { items, total, page, pageSize, setPage, setPageSize, loading, error } =
    usePagedList<User>({
      load: (nextPage, nextPageSize) =>
        listUsersPaged({
          page: nextPage,
          pageSize: nextPageSize,
          q: debouncedSearch || undefined,
        }),
      errorMessage: "Unable to load users.",
      resetDeps: [reloadToken, debouncedSearch],
    });

  const onConfirmDelete = async () => {
    if (deletingId == null) return;
    setPendingDelete(true);
    try {
      await deleteUser(String(deletingId));
      toast.success("User deleted.");
      setDeletingId(null);
      setReloadToken((token) => token + 1);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to delete user.",
      );
    } finally {
      setPendingDelete(false);
    }
  };

  return (
    <>
      <ListPage
        toolbar={
          <PageActions>
            <Input
              className="min-w-[16rem] w-full max-w-md sm:w-[22rem] sm:flex-none"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by name, email, or role"
              aria-label="Search users"
            />
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <Button asChild>
                <Link to={PATHS.USER_NEW}>Create User</Link>
              </Button>
            </div>
          </PageActions>
        }
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      >
        <DataTable
          columnCount={5}
          loading={loading}
          error={error}
          empty={
            debouncedSearch ? "No users match your search." : "No users yet."
          }
          isEmpty={items.length === 0}
          headers={
            <>
              <TableHead>ID</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="w-[7rem] text-right">Action</TableHead>
            </>
          }
        >
          {items.map((user) => (
            <tr key={user.id} className="border-t border-border">
              <TableCell className="text-muted-foreground">{user.id}</TableCell>
              <TableCell className="font-medium text-primary">
                {user.name}
              </TableCell>
              <TableCell>{user.email}</TableCell>
              <TableCell>{ROLE_LABELS[user.role] ?? user.role}</TableCell>
              <TableCell>
                <div className="flex items-center justify-end gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${user.name}`}
                    onClick={() => navigate(userDetailPath(user.id))}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:text-destructive"
                    aria-label={`Delete ${user.name}`}
                    onClick={() => setDeletingId(user.id)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </TableCell>
            </tr>
          ))}
        </DataTable>
      </ListPage>

      <ConfirmDialog
        open={deletingId != null}
        title="Delete user?"
        description="This removes the user from the Users list."
        confirmLabel="Delete"
        destructive
        pending={pendingDelete}
        onConfirm={() => {
          void onConfirmDelete();
        }}
        onCancel={() => {
          if (!pendingDelete) setDeletingId(null);
        }}
      />
    </>
  );
};

export const UserFormPage = () => {
  const { userId } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState<UserFormState>(emptyUser);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(Boolean(userId));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const isEdit = Boolean(userId);

  useEffect(() => {
    if (!userId) return;
    const load = async () => {
      try {
        const user = await getUser(userId);
        setForm({
          name: user.name,
          email: user.email,
          role: user.role,
          password: "",
        });
        setConfirmPassword("");
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : "Unable to load user.",
        );
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [userId]);

  const onSubmit = async () => {
    const password = form.password?.trim() ?? "";
    const confirm = confirmPassword.trim();

    if (!form.name.trim()) {
      setError("Name is required.");
      return;
    }
    if (!form.email.trim()) {
      setError("Email is required.");
      return;
    }
    if (form.role === "") {
      setError("Role is required.");
      return;
    }
    if (!isEdit && !password) {
      setError("Password is required.");
      return;
    }
    if (password || confirm) {
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      if (password !== confirm) {
        setError("Password and re-enter password do not match.");
        return;
      }
    }

    setSubmitting(true);
    setError(null);
    try {
      const payload: UserInput = {
        name: form.name,
        email: form.email,
        role: form.role,
        ...(password ? { password } : {}),
      };
      if (userId) {
        await updateUser(userId, payload);
        toast.success(password ? "User and password updated." : "User saved.");
        setForm((current) => ({ ...current, password: "" }));
        setConfirmPassword("");
        setShowPassword(false);
        setShowConfirmPassword(false);
      } else {
        await createUser({ ...payload, password });
        toast.success("User created.");
        navigate(PATHS.USERS);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to save user.");
    } finally {
      setSubmitting(false);
    }
  };

  const onDelete = async () => {
    if (!userId) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteUser(userId);
      toast.success("User deleted.");
      navigate(PATHS.USERS);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to delete user.",
      );
    } finally {
      setDeleting(false);
    }
  };

  const passwordRequired = !isEdit;

  return (
    <FormPage
      onSubmit={onSubmit}
      onDelete={isEdit ? onDelete : undefined}
      isEdit={isEdit}
      entityLabel="user"
      loading={loading}
      error={error}
      skeletonFields={5}
      submitting={submitting}
      deleting={deleting}
      actions={
        <>
          <Button type="button" variant="outline" asChild>
            <Link to={PATHS.USERS}>Back</Link>
          </Button>
          <Button type="submit" disabled={submitting || deleting}>
            {submitting ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <Field id="userName" label="Name" required>
        <Input
          id="userName"
          required
          value={form.name}
          onChange={(event) =>
            setForm((current) => ({ ...current, name: event.target.value }))
          }
        />
      </Field>
      <Field id="userEmail" label="Email" required>
        <Input
          id="userEmail"
          type="email"
          required
          value={form.email}
          onChange={(event) =>
            setForm((current) => ({ ...current, email: event.target.value }))
          }
        />
      </Field>
      <Field
        id="userPassword"
        label={isEdit ? "New Password" : "Password"}
        required={passwordRequired}
      >
        <div className="relative">
          <Input
            id="userPassword"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required={passwordRequired}
            minLength={
              passwordRequired || Boolean(form.password?.trim()) ? 8 : undefined
            }
            className="pr-10"
            value={form.password ?? ""}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                password: event.target.value,
              }))
            }
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute top-1/2 right-1 h-8 w-8 -translate-y-1/2 text-muted-foreground"
            aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword((current) => !current)}
          >
            {showPassword ? <EyeOff /> : <Eye />}
          </Button>
        </div>
      </Field>
      <Field
        id="userConfirmPassword"
        label={isEdit ? "Re-enter New Password" : "Re-enter Password"}
        required={passwordRequired}
      >
        <div className="relative">
          <Input
            id="userConfirmPassword"
            type={showConfirmPassword ? "text" : "password"}
            autoComplete="new-password"
            required={
              passwordRequired ||
              Boolean(form.password?.trim() || confirmPassword)
            }
            minLength={
              passwordRequired || Boolean(form.password?.trim()) ? 8 : undefined
            }
            className="pr-10"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute top-1/2 right-1 h-8 w-8 -translate-y-1/2 text-muted-foreground"
            aria-label={
              showConfirmPassword
                ? "Hide re-enter password"
                : "Show re-enter password"
            }
            onClick={() => setShowConfirmPassword((current) => !current)}
          >
            {showConfirmPassword ? <EyeOff /> : <Eye />}
          </Button>
        </div>
      </Field>
      <Field id="userRole" label="Role" required>
        <Select
          value={form.role === "" ? undefined : String(form.role)}
          onValueChange={(value) =>
            setForm((current) => ({
              ...current,
              role: roleFromValue(value),
            }))
          }
        >
          <SelectTrigger id="userRole">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ALL_ROLES.map((role) => (
              <SelectItem key={role} value={String(role)}>
                {ROLE_LABELS[role]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </FormPage>
  );
};
