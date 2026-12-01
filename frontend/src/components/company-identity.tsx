import { COMPANY_INFO } from "@/lib/company";

export function CompanyIdentity({
  className = "",
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={`flex min-w-0 items-center gap-3 ${className}`}>
      <img
        src={COMPANY_INFO.logoPath}
        alt=""
        className={`shrink-0 object-contain ${compact ? "h-9 w-16" : "h-12 w-20"}`}
      />
      <div className="min-w-0">
        <h2
          className={`font-black uppercase text-slate-900 ${
            compact ? "text-[10px]" : "text-sm"
          }`}
        >
          {COMPANY_INFO.name}
        </h2>
        <p className="text-[8px] leading-snug text-slate-600">
          {COMPANY_INFO.address}
        </p>
        <p className="text-[8px] leading-snug text-slate-600">
          {COMPANY_INFO.phone} · {COMPANY_INFO.email}
        </p>
      </div>
    </div>
  );
}
