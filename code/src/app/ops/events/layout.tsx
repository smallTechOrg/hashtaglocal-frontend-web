import SubTabs from "../components/SubTabs";

/** Sub-tabs under Ops → Events. Add a tab here to put a new events page under the Events top tab. */
const EVENT_TABS = [
  { href: "/ops/events", label: "Review" },
  { href: "/ops/events/sources", label: "Sources" },
];

export default function EventsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SubTabs label="Events sections" tabs={EVENT_TABS} />
      {children}
    </>
  );
}
