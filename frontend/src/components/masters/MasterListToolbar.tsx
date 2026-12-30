import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  PageActions,
  ToolbarControls,
  ToolbarGroup,
} from "@/components/feedback/PageStatus";
import { Button } from "@/components/ui/button";
import { CountrySelect } from "@/components/ui/country-select";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MASTER_STATUS_LABELS, MASTER_STATUSES } from "@/constants/rfq";
import { ALL_FILTER_VALUE } from "@/constants/ui";
import { useDebouncedValue } from "@/lib/useDebouncedValue";

export const useMasterListFilters = () => {
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q);
  const [country, setCountry] = useState("");
  const [status, setStatus] = useState("");

  return { q, setQ, debouncedQ, country, setCountry, status, setStatus };
};

type MasterListToolbarProps = {
  q: string;
  onQChange: (value: string) => void;
  searchPlaceholder: string;
  country: string;
  onCountryChange: (value: string) => void;
  status: string;
  onStatusChange: (value: string) => void;
  addTo: string;
  addLabel: string;
  extraAction?: ReactNode;
};

export const MasterListToolbar = ({
  q,
  onQChange,
  searchPlaceholder,
  country,
  onCountryChange,
  status,
  onStatusChange,
  addTo,
  addLabel,
  extraAction,
}: MasterListToolbarProps) => (
  <PageActions>
    <Input
      className="w-full sm:w-[22rem] sm:flex-none"
      value={q}
      onChange={(event) => onQChange(event.target.value)}
      placeholder={searchPlaceholder}
    />
    <ToolbarControls>
      <ToolbarGroup>
        <div className="min-w-0 sm:w-[14rem]">
          <CountrySelect
            id="listCountry"
            value={country}
            onChange={onCountryChange}
            placeholder="All countries"
            allowClear
          />
        </div>
        <Select
          value={status || ALL_FILTER_VALUE}
          onValueChange={(value) =>
            onStatusChange(value === ALL_FILTER_VALUE ? "" : value)
          }
        >
          <SelectTrigger className="sm:w-[9.5rem]" aria-label="Status">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_FILTER_VALUE}>All statuses</SelectItem>
            <SelectItem value={MASTER_STATUSES.ACTIVE}>
              {MASTER_STATUS_LABELS.ACTIVE}
            </SelectItem>
            <SelectItem value={MASTER_STATUSES.INACTIVE}>
              {MASTER_STATUS_LABELS.INACTIVE}
            </SelectItem>
          </SelectContent>
        </Select>
      </ToolbarGroup>
      {extraAction}
      <Button asChild>
        <Link to={addTo}>{addLabel}</Link>
      </Button>
    </ToolbarControls>
  </PageActions>
);
