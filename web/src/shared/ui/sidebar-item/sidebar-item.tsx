import { createContext, use, type ComponentProps } from "react";
import { tv } from "../../lib/tv";

const sidebarItem = tv({
  slots: {
    root: [
      "flex w-52 cursor-pointer items-center gap-3 rounded px-3 py-2.5 transition-colors outline-none",
      "focus-visible:ring-2 focus-visible:ring-accent/60",
      "aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent",
    ],
    icon: "inline-flex size-[18px] shrink-0 [&>svg]:size-full",
    label: "font-sans text-sm",
  },
  variants: {
    active: {
      true: {
        root: "bg-accent-12",
        icon: "text-accent",
        label: "font-semibold text-fg",
      },
      false: {
        root: "hover:bg-white/5",
        icon: "text-muted",
        label: "font-medium text-muted",
      },
    },
  },
  defaultVariants: { active: false },
});

const ActiveContext = createContext(false);

type SidebarItemRootProps = ComponentProps<"a"> & {
  active?: boolean;
  /** Item indisponível: sem navegação, fora da ordem de foco e anunciado como desabilitado. */
  disabled?: boolean;
};

function SidebarItemRoot({
  active = false,
  disabled = false,
  className,
  href,
  onClick,
  ...props
}: SidebarItemRootProps) {
  const isActive = active && !disabled;
  return (
    <ActiveContext value={isActive}>
      <a
        role={disabled ? "link" : undefined}
        aria-disabled={disabled || undefined}
        aria-current={isActive ? "page" : undefined}
        href={disabled ? undefined : href}
        onClick={disabled ? undefined : onClick}
        className={sidebarItem({ active: isActive }).root({ className })}
        {...props}
      />
    </ActiveContext>
  );
}

function SidebarItemIcon({ className, ...props }: ComponentProps<"span">) {
  const active = use(ActiveContext);
  return (
    <span
      aria-hidden
      className={sidebarItem({ active }).icon({ className })}
      {...props}
    />
  );
}

function SidebarItemLabel({ className, ...props }: ComponentProps<"span">) {
  const active = use(ActiveContext);
  return (
    <span className={sidebarItem({ active }).label({ className })} {...props} />
  );
}

export const SidebarItem = {
  Root: SidebarItemRoot,
  Icon: SidebarItemIcon,
  Label: SidebarItemLabel,
};
