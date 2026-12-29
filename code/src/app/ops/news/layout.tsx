import SubTabs from "../components/SubTabs";

/** Sub-tabs under Ops → News. */
const NEWS_TABS = [
  { href: "/ops/news", label: "Review" },
  { href: "/ops/news/setup", label: "Setup" },
];

export default function NewsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SubTabs label="News sections" tabs={NEWS_TABS} />
      {children}
    </>
  );
}
