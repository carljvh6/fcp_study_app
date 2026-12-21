export default function LifeLayout({ children }: LayoutProps<"/life">) {
  // Full width, so it lines up with Ward Management.
  return <main className="w-full min-w-0 flex-1 px-4 py-6 sm:px-6">{children}</main>;
}
