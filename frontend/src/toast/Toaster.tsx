import { Toaster as Sonner } from "sonner";

const Toaster = () => (
  <Sonner
    position="top-right"
    toastOptions={{
      classNames: {
        toast: "border bg-card text-card-foreground shadow-sm",
      },
    }}
  />
);

export { Toaster };
