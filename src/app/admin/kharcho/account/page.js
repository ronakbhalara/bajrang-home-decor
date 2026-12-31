import ExpenseAccountPage from "@/components/ExpenseAccountPage";

export const instant = false;

export default async function Page({ searchParams }) {
  const params = await searchParams;
  const id = typeof params?.id === "string" ? params.id : "";
  // The key gives every account its own filters and ticks.
  return <ExpenseAccountPage key={id} accountId={id} />;
}
