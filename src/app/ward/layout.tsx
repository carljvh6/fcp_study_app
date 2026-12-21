export default function WardLayout({ children }: LayoutProps<"/ward">) {
  // Full width: the board has a column per ward.
  return <main className="w-full min-w-0 flex-1 px-4 py-6 sm:px-6">{children}</main>;
}
