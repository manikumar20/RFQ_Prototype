import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAuth } from "@/auth/useAuth";
import { ROLE_LABELS } from "@/constants/roles";

export const DashboardPage = () => {
  const { user } = useAuth();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Dashboard</CardTitle>
        <CardDescription>
          {user
            ? `Signed in as ${user.name} (${ROLE_LABELS[user.role]}).`
            : "You are signed in."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">
          RFQ workflows will appear here.
        </p>
      </CardContent>
    </Card>
  );
};
