export type AppIconName =
  | "person-add"
  | "search"
  | "chevron-right"
  | "person-search"
  | "wallet"
  | "edit"
  | "close";

type AppIconProps = {
  name: AppIconName;
  className?: string;
};

const paths: Record<AppIconName, string> = {
  "person-add": "M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m5-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm11-5v6m-3-3h6",
  search: "m20 20-4.2-4.2M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z",
  "chevron-right": "m9 18 6-6-6-6",
  "person-search": "M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m5-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm12 7 2 2m-1-5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  wallet: "M20 8V5a2 2 0 0 0-2-2H5a3 3 0 0 0 0 6h15v10a2 2 0 0 1-2 2H5a3 3 0 0 1-3-3V6m18 5h-5a2 2 0 0 0 0 4h5v-4Zm-5 2h.01",
  edit: "M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z",
  close: "m18 6-12 12M6 6l12 12",
};

export function AppIcon({ name, className }: AppIconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
