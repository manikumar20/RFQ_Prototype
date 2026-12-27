import { createContext, useContext, useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

const PageTitleContext = createContext<(value: string | null) => void>(
  () => {},
);

const PageHeaderActionsContext = createContext<HTMLElement | null>(null);

export const PageTitleProvider = ({
  value,
  actionsSlot,
  children,
}: {
  value: (next: string | null) => void;
  actionsSlot: HTMLElement | null;
  children: ReactNode;
}) => (
  <PageTitleContext.Provider value={value}>
    <PageHeaderActionsContext.Provider value={actionsSlot}>
      {children}
    </PageHeaderActionsContext.Provider>
  </PageTitleContext.Provider>
);

export const usePageTitle = (title: string | null) => {
  const setTitle = useContext(PageTitleContext);
  useEffect(() => {
    setTitle(title);
    return () => setTitle(null);
  }, [setTitle, title]);
};

/** Shows its children at the top right of the app header. */
export const PageHeaderActions = ({ children }: { children: ReactNode }) => {
  const slot = useContext(PageHeaderActionsContext);
  return slot ? createPortal(children, slot) : null;
};
