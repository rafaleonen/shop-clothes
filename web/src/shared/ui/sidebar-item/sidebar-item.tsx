import { createContext, use, type ComponentProps } from "react";
import { tv } from "../../lib/tv";
import { Link, type LinkProps } from "react-router";

const sidebarItem = tv({
  slots: {
    root: [
      "flex w-52 cursor-pointer items-center gap-3 rounded px-3 py-2.5 transition-colors outline-none",
      "focus-visible:ring-2 focus-visible:ring-accent/60",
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

type SidebarItemRootProps = LinkProps & { active?: boolean };

function SidebarItemRoot({
  active = false,
  className,
  ...props
}: SidebarItemRootProps) {
  return (
    <ActiveContext value={active}>
      <Link
        aria-current={active ? "page" : undefined}
        className={sidebarItem({ active }).root({ className })}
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
